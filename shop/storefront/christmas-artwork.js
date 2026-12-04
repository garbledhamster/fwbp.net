(function (global) {
  const availability = Object.freeze({start: "2026-12-01T06:00:00.000Z", end: "2026-12-26T06:00:00.000Z"});
  const entries = [
    ["hat", "Christmas Bryan · Santa hat", "bryan-christmas-hat.svg"],
    ["sweater", "Christmas Bryan · Fishing sweater", "bryan-christmas-sweater.svg"]
  ];
  const christmasArtwork = entries.map(([id, name, file]) => Object.freeze({
    id: "bryan-christmas-" + id + "-2026",
    version: "1",
    name,
    thumbnail: "assets/" + file,
    printAsset: "assets/" + file,
    category: "Christmas Bryan",
    availability,
    techniques: Object.freeze(["print"]),
    products: Object.freeze(["tee"])
  }));
  global.TackleChristmasArtwork = Object.freeze(christmasArtwork);
})(globalThis);
