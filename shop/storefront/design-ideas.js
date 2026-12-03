// Ideas are arrangements of approved library art, with coordinates relative to each print area.
const designIdeas = (() => {
  const centered = (art, size = 72) => [art,50,50,size];
  const chest = art => [art,83,17,20];
  const pair = (first,second) => [[first,30,50,34],[second,70,50,34]];
  const stacked = (top,bottom) => [[top,50,30,44],[bottom,50,73,30]];
  const panel = (name, artwork) => ({name, panels:{main:artwork}});
  const apparel = (name, front, back = []) => ({name, panels:{Front:front,Back:back}});

  return {
    tee:[
      apparel("Classic Counter",[chest("bp")],[centered("fwbp-classic")]),
      apparel("Walleye Weekend",[chest("fwbp")],[centered("walleye-catch",78)]),
      apparel("Pike Water",[centered("northern-pike",78)],[centered("bp",34)]),
      apparel("Two Logos",pair("bp","fwbp"))
    ],
    sweatshirt:[
      apparel("Minnesota Crew",[centered("original-fwbp-06",78)]),
      apparel("Early Ice",[chest("bp")],[centered("on-the-jig",80)]),
      apparel("Crew Standard",[centered("fwbp-classic",65)],[centered("bp",32)]),
      apparel("After the Catch",stacked("walleye-portrait","fwbp"))
    ],
    longsleeve:[
      apparel("On the Jig",[chest("original-fwbp-08")],[centered("on-the-jig",78)]),
      apparel("Paddle Day",[chest("bp")],[centered("kayak-bryan",80)]),
      apparel("Minnesota Mark",[centered("original-fwbp-06",68)]),
      apparel("Behind the Lens",stacked("underwater-camera","bp"),[centered("fwbp",38)])
    ],
    hoodie:[
      apparel("Dockside Zip",[chest("bp")],[centered("fwbp-classic",78)]),
      apparel("Landing Net",[chest("fwbp")],[centered("walleye-catch",78)]),
      apparel("Twin Chest Marks",[chest("bp"),["original-fwbp-06",17,17,20]]),
      apparel("Keep On Jigging",[chest("original-fwbp-08")],[centered("keep-on-jigging",82)])
    ],
    mug:[
      panel("First Pour",[centered("bp",76)]),
      panel("Mugshot",stacked("bryan-portrait","fwbp")),
      panel("Two at the Counter",pair("bp","fwbp-classic")),
      panel("Morning Walleye",[centered("walleye-portrait",80)])
    ],
    hat:[
      panel("BP Classic",[centered("bp",76)]),
      panel("Minnesota Cap",[centered("original-fwbp-06",78)]),
      panel("FWBP Heritage",[centered("fwbp-classic",82)]),
      panel("Jigging Club",[centered("original-fwbp-08",86)])
    ],
    beanie:[
      panel("Ice Blueprints",[centered("bp",76)]),
      panel("North Star",[centered("original-fwbp-06",70)]),
      panel("Cuff Classic",[centered("fwbp",78)]),
      panel("Winter Jig",[centered("original-fwbp-07",73)])
    ],
    tumbler:[
      panel("Counter Tall",[centered("fwbp",82)]),
      panel("Kayak Pair",stacked("kayak-bryan","bp")),
      panel("Pike Water",[centered("northern-pike",85)]),
      panel("Two Marks",pair("bp","fwbp-classic"))
    ],
    bottle:[
      panel("Creek Bottle",[centered("bp",76)]),
      panel("Launch Day",[centered("kayak-bryan",83)]),
      panel("Minnesota Water",stacked("original-fwbp-06","bp")),
      panel("Under the Surface",stacked("underwater-camera","fwbp"))
    ],
    sticker:[
      panel("BP Decal",[centered("bp",88)]),
      panel("Minnesota Decal",[centered("original-fwbp-06",85)]),
      panel("Fish Pair",pair("walleye-portrait","northern-pike")),
      panel("Jigging Decal",[centered("original-fwbp-08",91)])
    ]
  };
})();

function ideaState(current, idea) {
  const {hex} = catalog[current.model].colors[current.color];
  const ink = darkGarment(hex) ? "White" : "Black";
  let next = {...current,primaryInk:ink,secondaryInk:ink,thread:ink};
  for (const {label,slot} of printLocations(current)) {
    const context = layerContext(current,label,slot);
    const layers = (idea.panels[label] ?? idea.panels.main ?? [])
      .filter(([id]) => Object.hasOwn(artwork,id) && (!isEmbroidery(current) || artwork[id].logo))
      .map(([art,x,y,size],index) => ({
        art, id:index === 0 ? "base" : "added-" + index,
        geometry:TacklePlacement.bound({x,y,size:size * Math.min(1,context.ratio)},context.ratio,context.minimum)
      }));
    const [base,...extras] = layers;
    next = editLayerRecord(next,context,() => ({...blankLayers,
      baseArt:base?.art ?? "", baseGeometry:base?.geometry ?? null,
      selected:base?.id ?? null, next:Math.max(1,layers.length), extras
    }),false);
  }
  return next;
}
