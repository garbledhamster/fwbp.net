// Private artwork primitives. The caller must provide an authenticated, random
// session capability and a trusted decoder that fully decodes the image bytes.
// This module is not connected to the checkout or a provider on its own.
const MAX_BYTES=20*1024*1024;
const MAX_PIXELS=40_000_000;
const RETENTION_MS=30*24*60*60*1000;
const validOwner=owner=>typeof owner==='string' && /^[a-f0-9]{64}$/.test(owner);
const validId=id=>typeof id==='string' && /^[a-f0-9]{32}$/.test(id);
const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
export async function keyFor(owner,id) {
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(owner));
  return `private-uploads/${hex(new Uint8Array(digest))}/${id}`;
}

export function createCustomerArtService({storage,inspect,now=Date.now}) {
  if (!storage || typeof storage.put!=='function' || typeof storage.get!=='function' || typeof inspect!=='function') throw Error('Private storage and trusted decoder required');
  return {
    async upload({owner,bytes,contentType,permission}) {
      if (!validOwner(owner) || permission!==true || !(bytes instanceof Uint8Array) || !bytes.byteLength || bytes.byteLength>MAX_BYTES || !['image/png','image/jpeg'].includes(contentType)) throw Error('Invalid upload');
      // Inspection must fully decode, reject corrupt/truncated files and enforce
      // resource limits. Header parsing alone does not satisfy this contract.
      const image=await inspect(bytes);
      if (!image || image.format!==(contentType==='image/png'?'png':'jpeg') || !Number.isSafeInteger(image.width) || !Number.isSafeInteger(image.height) || image.width<1 || image.height<1 || image.width*image.height>MAX_PIXELS) throw Error('Invalid image');
      const id=hex(crypto.getRandomValues(new Uint8Array(16)));
      const metadata={contentType,width:image.width,height:image.height,expiresAt:now()+RETENTION_MS};
      await storage.put(await keyFor(owner,id),bytes,metadata);
      return {id,...metadata};
    },
    async read({owner,id}) {
      if (!validOwner(owner) || !validId(id)) return null;
      const object=await storage.get(await keyFor(owner,id));
      if (!object || !Number.isFinite(object.metadata?.expiresAt) || object.metadata.expiresAt<=now()) return null;
      return {bytes:object.value,...object.metadata};
    }
  };
}

// R2 bucket must be private, without public access or a public custom domain.
// Provisioning, lifecycle deletion, rate limits, and paid-order retention are
// deployment gates and are not established by this adapter.
export function createR2CustomerArtStorage(bucket) {
  if (!bucket || typeof bucket.put!=='function' || typeof bucket.get!=='function') throw Error('Private R2 binding required');
  return {
    async put(key,bytes,metadata) {
      const object=await bucket.put(key,bytes,{
        onlyIf:{etagDoesNotMatch:'*'},
        httpMetadata:{contentType:metadata.contentType},
        customMetadata:{contentType:metadata.contentType,width:String(metadata.width),height:String(metadata.height),expiresAt:String(metadata.expiresAt)}
      });
      if (!object) throw Error('Upload already exists');
    },
    async get(key) {
      const object=await bucket.get(key);
      if (!object) return null;
      const meta=object.customMetadata || {};
      return {value:new Uint8Array(await object.arrayBuffer()),metadata:{contentType:meta.contentType,width:Number(meta.width),height:Number(meta.height),expiresAt:Number(meta.expiresAt)}};
    }
  };
}
