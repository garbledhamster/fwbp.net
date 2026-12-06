// Immutable IDs and versions are retained for historical order snapshots.
(() => {
  const entries = [];
  const additions = [
    {id:'fwbp-dot-net-v1',name:'FWBP.NET',printAsset:'assets/fwbp-dot-net.png?v=complete-t',category:'Logos'},
    {id:'ice-jig-v1',name:'Ice Jig',printAsset:'assets/ice-jig.svg',category:'Fishing'},
    {id:'sunburst-spoon-v1',name:'Sunburst Spoon',printAsset:'assets/sunburst-spoon.svg',category:'Fishing'},
    {id:'river-stripe-spoon-v1',name:'River Stripe Spoon',printAsset:'assets/river-stripe-spoon.svg',category:'Fishing'},
    {id:'bryan-ice-outfit-v1',name:'Bryan Ice Outfit',printAsset:'assets/collection/bryan-full-body-jig.webp',category:'Bryan'},
    {id:'bryan-kayak-outfit-v1',name:'Bryan Kayak Outfit',printAsset:'assets/collection/bryan-kayak.webp',category:'Bryan'}
  ];
  const shapes = [['circle','Circle'], ['square','Square'], ['oval','Oval'], ['diamond','Diamond'], ['triangle','Triangle'], ['half-circle','Half circle'], ['half-ring','Half-ring'], ['rectangle','Rectangle'], ['arrow','Arrow'], ['splash','Paint splash'], ['border','Border']]
    .map(([slug,name]) => ({id:'shape-'+slug+'-v1',name,printAsset:'assets/shape-'+slug+'.svg',category:'Shapes',shape:true}));
  function initialize(legacy) {
    if (entries.length) return;
    const old = Object.entries(legacy).map(([id,asset]) => ({id,version:1,name:asset.name,thumbnail:asset.src,printAsset:asset.src,
      category:asset.logo ? 'Logos' : ['walleye-catch','northern-pike','walleye-portrait'].includes(id) ? 'Fish' : 'Bryan',
      techniques:asset.logo ? ['print','embroidery'] : ['print'], products:null, archived:false}));
    entries.push(...old,...[...additions,...shapes,...(window.TackleChristmasArtwork ?? [])].map(entry => ({version:1,techniques:['print'],products:null,archived:false,thumbnail:entry.printAsset,...entry})));
    // An artwork ID is a versioned key. Append future versions under new IDs
    // so persisted drafts can always resolve the exact original asset.
    if (new Set(entries.map(entry=>entry.id)).size!==entries.length) throw Error('Artwork IDs must be immutable');
    for (const entry of entries) if (!legacy[entry.id]) legacy[entry.id] = {name:entry.name,src:entry.printAsset,logo:entry.techniques.includes('embroidery'),shape:entry.shape};
  }
  function get(id,version) { return entries.find(entry => entry.id === id && entry.version === version); }
  function list({now = new Date(),product,technique} = {}) {
    const time = +now;
    return entries.filter(entry => !entry.archived && (!entry.availability?.start || time >= Date.parse(entry.availability.start))
      && (!entry.availability?.end || time < Date.parse(entry.availability.end))
      && (!product || !entry.products || entry.products.includes(product))
      && (!technique || entry.techniques.includes(technique)));
  }
  function versionFor(id) { return entries.find(entry => entry.id === id)?.version; }
  window.TackleArtworkCatalog = {initialize,get,list,versionFor};
})();
