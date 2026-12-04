// Print equivalents of the two unbranded catalog spoon graphics.
const files = Object.freeze({
  'river-stripe-spoon-v1': Object.freeze({name:'river-stripe-spoon.png',digest:'2f091ccaa1978489ed40709778f9e23d8257452743b697876cd2d3735712e754'}),
  'sunburst-spoon-v1': Object.freeze({name:'sunburst-spoon.png',digest:'11902a149e2c01859e89b49f0552890dfbd296b043c5aeffafe65a44090e6a47'})
});

export async function readStockPrint(id, env) {
  if (!Object.hasOwn(files,id) || !env.ASSETS?.fetch) return null;
  const file=files[id];
  const url=new URL('/print-stock/'+file.name,env.CHECKOUT_ORIGIN);
  const response=await env.ASSETS.fetch(new Request(url,{redirect:'error'}));
  if (!response.ok) return null;
  const bytes=new Uint8Array(await response.arrayBuffer());
  if (bytes.length>300_000) return null;
  const actual=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');
  return actual===file.digest ? {bytes,width:1800,height:3600,contentType:'image/png',version:1} : null;
}
