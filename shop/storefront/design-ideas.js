// Ideas are arrangements of approved library art, with coordinates relative to each print area.
const designIdeas = (() => {
  const centered = (art, size = 72) => [art,50,50,size];
  const chest = art => [art,83,17,20];
  const pair = (first,second) => [[first,30,50,34],[second,70,50,34]];
  const stacked = (top,bottom) => [[top,50,30,44],[bottom,50,73,30]];
  const columnLayout = {grid:"1x3",gap:12,clippedRows:[0]};
  const columns = (left,middle,right) => [[left,32,50,64],[middle,50,50,72],[right,68,50,64]];
  const columnPanel = (name,left,middle,right) => ({
    name, panels:{main:columns(left,middle,right)}, layouts:{main:columnLayout}
  });
  const columnBack = (name,front,left,middle,right) => ({
    name, panels:{Front:front,Back:columns(left,middle,right)}, layouts:{Back:columnLayout}
  });
  const panel = (name, artwork) => ({name, panels:{main:artwork}});
  const apparel = (name, front, back = []) => ({name, panels:{Front:front,Back:back}});

  return {
    tee:[
      apparel("Classic Counter",[chest("bp")],[centered("fwbp-classic")]),
      apparel("Walleye Weekend",[chest("fwbp")],[centered("walleye-catch",78)]),
      apparel("Pike Water",[centered("northern-pike",78)],[centered("bp",34)]),
      apparel("Two Logos",pair("bp","fwbp")),
      columnBack("Three Bryans",[],"bryan-thumbs-up","bryan-portrait","over-the-shoulder"),
      apparel("Fish Camp",stacked("original-fwbp-06","bp"),[centered("over-the-shoulder",87)])
    ],
    sweatshirt:[
      apparel("Minnesota Crew",[centered("original-fwbp-06",78)]),
      apparel("Early Ice",[chest("bp")],[centered("on-the-jig",80)]),
      apparel("Crew Standard",[centered("fwbp-classic",65)],[centered("bp",32)]),
      apparel("After the Catch",stacked("walleye-portrait","fwbp")),
      columnBack("Ice Crew",[],"over-the-shoulder","on-the-jig","keep-on-jigging"),
      apparel("Cabin Crest",[centered("original-fwbp-06",83)],[centered("fwbp",36)])
    ],
    longsleeve:[
      apparel("On the Jig",[chest("original-fwbp-08")],[centered("on-the-jig",78)]),
      apparel("Paddle Day",[chest("bp")],[centered("kayak-bryan",80)]),
      apparel("Minnesota Mark",[centered("original-fwbp-06",68)]),
      apparel("Behind the Lens",stacked("underwater-camera","bp"),[centered("fwbp",38)]),
      columnBack("Waterline",[],"kayak-bryan","face-to-face","underwater-camera"),
      apparel("Pike Patrol",[chest("bp")],stacked("northern-pike","original-fwbp-05"))
    ],
    hoodie:[
      apparel("Dockside Zip",[chest("bp")],[centered("fwbp-classic",78)]),
      apparel("Landing Net",[chest("fwbp")],[centered("walleye-catch",78)]),
      apparel("Twin Chest Marks",[chest("bp"),["original-fwbp-06",17,17,20]]),
      apparel("Keep On Jigging",[chest("original-fwbp-08")],[centered("keep-on-jigging",82)]),
      columnBack("On the Lookout",[],"leaning-in","bryan-portrait","face-to-face"),
      apparel("Late Launch",[chest("original-fwbp-06")],stacked("kayak-bryan","bp"))
    ],
    mug:[
      panel("First Pour",[centered("bp",76)]),
      panel("Ice Fishing Stories",[["on-the-jig",25,50,85],["bp",75,50,68]]),
      panel("Two at the Counter",pair("bp","fwbp-classic")),
      panel("Morning Walleye",[centered("walleye-portrait",80)]),
      columnPanel("Coffee Crew","bryan-thumbs-up","bryan-portrait","welcome-bryan"),
      panel("Pike Before Work",stacked("northern-pike","original-fwbp-06"))
    ],
    hat:[
      panel("BP Classic",[centered("bp",76)]),
      panel("Minnesota Cap",[centered("original-fwbp-06",78)]),
      panel("FWBP Heritage",[centered("fwbp-classic",82)]),
      {name:"Jigging Club",panels:{main:[centered("bp",80)],"Left side":[centered("jig",86)]}},
      panel("Two Badges",pair("bp","original-fwbp-06")),
      panel("Original Camp",[centered("original-fwbp-05",86)])
    ],
    beanie:[
      panel("Ice Blueprints",[centered("bp",76)]),
      panel("North Star",[centered("original-fwbp-06",70)]),
      panel("Cuff Classic",[centered("fwbp",78)]),
      panel("Winter Jig",[centered("original-fwbp-07",73)]),
      panel("Cuff Pair",pair("bp","fwbp-classic")),
      panel("Original Winter",[centered("original-fwbp-05",83)])
    ],
    tumbler:[
      panel("Counter Tall",[centered("fwbp",82)]),
      panel("Kayak Pair",stacked("kayak-bryan","bp")),
      panel("Pike Water",[centered("northern-pike",85)]),
      panel("Two Marks",pair("bp","fwbp-classic")),
      columnPanel("Fishing Stories","on-the-jig","bryan-portrait","kayak-bryan"),
      panel("North Water",stacked("face-to-face","original-fwbp-06"))
    ],
    bottle:[
      panel("Creek Bottle",[centered("bp",76)]),
      panel("Launch Day",[centered("kayak-bryan",83)]),
      panel("Minnesota Water",stacked("original-fwbp-06","bp")),
      panel("Under the Surface",stacked("underwater-camera","fwbp")),
      columnPanel("Boat Crew","kayak-bryan","bryan-thumbs-up","leaning-in"),
      panel("Pike Run",stacked("northern-pike","original-fwbp-05"))
    ],
    sticker:[
      panel("BP Decal",[centered("bp",88)]),
      panel("Minnesota Decal",[centered("original-fwbp-06",85)]),
      panel("Fish Pair",pair("walleye-portrait","northern-pike")),
      panel("Jigging Decal",[centered("original-fwbp-08",91)]),
      columnPanel("Portrait Strip","bryan-thumbs-up","bryan-portrait","welcome-bryan"),
      panel("Underwater Badge",stacked("underwater-camera","original-fwbp-05"))
    ]
  };
})();

function ideaPanel(idea, label, slot) {
  return idea.panels[label] ?? (slot === "primary" ? idea.panels.main : null) ?? [];
}

function ideaLayoutsFor(current, idea) {
  return Object.fromEntries(printLocations(current).map(({label,slot}) => [label,
    idea.layouts?.[label] ?? (slot === "primary" ? idea.layouts?.main : undefined)
  ]));
}

function ideaState(current, idea) {
  const {hex} = catalog[current.model].colors[current.color];
  const ink = darkGarment(hex) ? "White" : "Black";
  let next = {...current,primaryInk:ink,secondaryInk:ink,thread:ink};
  for (const {label,slot} of printLocations(current)) {
    const context = layerContext(current,label,slot);
    const layers = ideaPanel(idea,label,slot)
      .filter(([id]) => Object.hasOwn(artwork,id) && (!isEmbroidery(current) || artwork[id].logo))
      .map(([art,x,y,size],index) => ({
        art, id:index === 0 ? "base" : "added-" + index,
        geometry:TacklePlacement.bound({x,y,size:size * Math.min(1,context.ratio)},context.ratio,context.minimum)
      }));
    const [base,...extras] = layers;
    next = editLayerRecord(next,context,() => ({...blankLayers,
      baseArt:base?.art ?? "", baseGeometry:base?.geometry ?? null,
      thread:extraHatPanels[slot] ? ink : undefined,
      selected:base?.id ?? null, next:Math.max(1,layers.length), extras
    }),false);
  }
  return next;
}
