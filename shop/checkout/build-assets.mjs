import { cp, lstat, readFile, realpath, writeFile } from 'node:fs/promises';
import { dirname, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const own=dirname(fileURLToPath(import.meta.url));
const publicRoot=resolve(own,'../storefront');
const privateRoot=resolve(own,'private');

export async function buildAssets(outputPath,{ownerPilot=false}={}) {
  const output=resolve(outputPath);
  const outputStat=await lstat(output).catch(error=>{
    if (error.code!=='ENOENT') throw error;
  });
  const realOutput=outputStat ? await realpath(output) : resolve(await realpath(dirname(output)),output.split(sep).at(-1));
  const inside=(root, candidate)=>{
    const part=relative(root,candidate);
    return part==='' || (!part.startsWith('..'+sep) && part!=='..');
  };
  if ([publicRoot,privateRoot].some(root=>inside(root,realOutput) || inside(realOutput,root))) {
    throw Error('Choose an isolated output directory');
  }
  await cp(publicRoot,output,{recursive:true});
  await cp(privateRoot,output,{recursive:true});
  const editor=resolve(output,'customizer.html');
  let cart=await readFile(resolve(privateRoot,'cart-section.html'),'utf8');
  const source=await readFile(editor,'utf8');
  const intro='<div class="cart-intro"><span data-shop-icon="info"></span><p>Ordering is closed. Reloading clears your preview cart.</p></div>';
  if (!source.includes(intro) || !source.includes('<ol id="cart" role="list"></ol>')) throw Error('Private cart source changed');
  let introText='Private rehearsal. The fixed Classic tee uses a Stripe test card. The rest of the catalog is available to preview.';
  if (ownerPilot) {
    introText='Review the items in your cart or open the prepared sweatshirt order.';
    cart='  <p><a href="owner-sweatshirt.html">Review the prepared Charcoal L sweatshirt</a></p>\n'+cart;
    cart=cart.replace('class="rehearsal-cart"','class="rehearsal-cart" data-owner-pilot')
      .replace('Sandbox checkout','Custom tee checkout')
      .replace('Review a single eligible white tee in medium. The total shows whether your design is eligible for this private rehearsal.','Add a single white medium Next Level tee to your cart. Use Add Artwork to upload your PNG or JPEG.')
      .replace('  <p><a href="reviews.html?product=tee">Read tee reviews</a></p>','')
      .replace('Review test total','Review order total')
      .replace('US shipping','Standard shipping')
      .replace('Test tax','Tax')
      .replace('    <button type="button" id="rehearsal-start">Continue to Stripe Sandbox</button>',`    <form id="pilot-address">
      <fieldset>
        <legend>Shipping address</legend>
        <p>Delivery is limited to the Minnesota ZIP code set aside for this order.</p>
        <label>Full name <input name="name" autocomplete="shipping name" maxlength="100" required></label>
        <label>Street address <input name="line1" autocomplete="shipping address-line1" maxlength="100" required></label>
        <label>Apt or unit (optional) <input name="line2" autocomplete="shipping address-line2" maxlength="100"></label>
        <label>City <input name="city" autocomplete="shipping address-level2" maxlength="100" required></label>
        <label>ZIP code <input name="postalCode" autocomplete="shipping postal-code" inputmode="numeric" pattern="[0-9]{5}" maxlength="5" required></label>
      </fieldset>
    </form>
    <button type="button" id="rehearsal-start">Continue to payment</button>`);
    const statusPage=resolve(output,'checkout.html');
    const checkout=await readFile(statusPage,'utf8');
    await writeFile(statusPage,checkout.replace('rehearsal-return.js','rehearsal-return.js?v=persistent-cart-1').replace('class="rehearsal-return"','class="rehearsal-return" data-owner-pilot').replace('Checking your test order…','Checking your order…'));
    const storefront=resolve(output,'index.html');
    const home=await readFile(storefront,'utf8');
    await writeFile(storefront,home.replace('Ordering is closed.','Private custom tee checkout').replace('Ordering is closed for now. You can browse designs and try them in the merch customizer.','You can order a single white medium tee with your artwork on the front from the merch customizer.'));
  }
  const privateSource=ownerPilot
    ? source.replace(/((?:customizer(?:-state)?|layered-editor|canvas-first|product-view|placement-layout|print-quality|print-text|layers-panel|artwork-catalog)\.(?:js|css))(?:\?v=[^"]+)?"/g,'$1?v=designer-hotfix-1"')
    : source;
  await writeFile(editor,privateSource.replace("connect-src 'none'","connect-src 'self'").replace("img-src 'self' data:","img-src 'self' data: blob:")
    .replace('</head>','<link rel="stylesheet" href="rehearsal.css">\n'+(ownerPilot ? '<link rel="stylesheet" href="design-drafts.css">\n' : '')+'</head>')
    .replace(intro,`<div class="cart-intro"><span data-shop-icon="info"></span><p>${introText}</p></div>`)
    .replace('<ol id="cart" role="list"></ol>','<ol id="cart" role="list"></ol>\n'+cart)
    .replace('</body>','<script src="rehearsal-cart.js"></script>\n<script src="customer-art.js?v=private-shapes-1"></script>\n'+(ownerPilot ? '<script src="design-drafts.js?v=designer-hotfix-1"></script>\n<script src="print-export.js?v=designer-hotfix-1"></script>\n<script src="designer-print-proof.js?v=designer-hotfix-1"></script>\n' : '')+'</body>'));
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
  if (!process.argv[2]) throw Error('Supply an isolated output directory');
  await buildAssets(process.argv[2],{ownerPilot:process.argv.includes('--owner-pilot')});
}
