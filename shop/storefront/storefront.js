"use strict";

function showMerchFromOldLink() {
  if (location.hash === "#tackle") location.replace("#merch");
}
showMerchFromOldLink();
window.addEventListener("hashchange", showMerchFromOldLink);

for (const image of document.querySelectorAll(".merch-grid .design-art img")) {
  const showFallback = () => {
    const fallback = document.createElement("span");
    fallback.className = "art-unavailable";
    fallback.textContent = "Artwork preview unavailable";
    image.replaceWith(fallback);
  };
  image.addEventListener("error", showFallback, { once: true });
  if (image.complete && !image.naturalWidth) showFallback();
}
