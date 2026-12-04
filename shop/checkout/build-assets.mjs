import { cp, lstat, readFile, realpath, writeFile } from 'node:fs/promises';
import { dirname, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const own=dirname(fileURLToPath(import.meta.url));
const publicRoot=resolve(own,'../storefront');
const privateRoot=resolve(own,'private');

export async function buildAssets(outputPath) {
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
  const cart=await readFile(resolve(privateRoot,'cart-section.html'),'utf8');
  const source=await readFile(editor,'utf8');
  const intro='<div class="cart-intro"><span data-shop-icon="info"></span><p>Ordering is closed. Reloading clears your preview cart.</p></div>';
  if (!source.includes(intro) || !source.includes('<ol id="cart" role="list"></ol>')) throw Error('Private cart source changed');
  await writeFile(editor,source.replace("connect-src 'none'","connect-src 'self'").replace("img-src 'self' data:","img-src 'self' data: blob:")
    .replace('</head>','<link rel="stylesheet" href="rehearsal.css">\n</head>')
    .replace(intro,'<div class="cart-intro"><span data-shop-icon="info"></span><p>Private rehearsal. The fixed Classic tee uses a Stripe test card. The rest of the catalog is available to preview.</p></div>')
    .replace('<ol id="cart" role="list"></ol>','<ol id="cart" role="list"></ol>\n'+cart)
    .replace('</body>','<script src="rehearsal-cart.js"></script>\n<script src="customer-art.js"></script>\n</body>'));
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
  if (!process.argv[2]) throw Error('Supply an isolated output directory');
  await buildAssets(process.argv[2]);
}
