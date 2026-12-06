# Bryan’s merch customizer

Shoppers choose a product and place artwork from Bryan’s design collection on it.

## Language

**Design**:
One piece of artwork from Bryan’s merch collection.

**Print location**:
An area of a product that can hold artwork. Apparel has a front and a back print location.

**Print grid**:
An editing guide over a print area. Selecting a different preset clears the active side’s artwork, text, fills, and cell settings in one undoable change. The current preset and other sides keep their work. A cell chooses where new artwork goes, where the selected layer aligns, and which pieces Row or Column arranges. The 1 × 1 view uses the whole print area. Cells can be boxes, circles, or diamonds. An explicit parent cell holds the crop while the artwork moves. Whole print area lets artwork cross cell edges. Earlier layers without a chosen parent still follow the row-bleed rule and crop to the cell that contains their center when bleed is off. The gap adds gutters between cells. A cell can have a solid print color or remain transparent. The black editor backdrop is outside the print composition. Flat embroidery uses its own editing and output checks.

On phones, Artwork, Grid and Add artwork stay above the settings panel. Move, Size and Align stay below it, directly above Add to preview cart. The settings panel scrolls independently of the canvas and action bar.

**Design idea**:
One of six editable compositions for a product using approved artwork. Applying an idea saves the prior artwork and print-area layout for that product and style so it can be restored. Product options and saved preview receipts stay intact.

**Primary design**:
The shopper’s first artwork choice. It starts on the back of apparel and can swap locations with the secondary design.

**Secondary design**:
The shopper’s second artwork choice on apparel. It starts on the front, can swap with Primary when both layouts fit on the opposite side, and is remembered while a single-print product is selected.

**Customization**:
The chosen product and the artwork assigned to its print locations. Both locations start blank. A shopper can use the same design in both locations.

**Preview cart**:
A list of customizations the shopper has chosen to keep while trying the customizer. An item needs artwork or a printed background in at least one print location to be added. The receipt keeps the grid settings and color boxes from the moment the item was added.

**Printful variant**:
The provider’s catalog entry for a specific product, color, and size. The preview cart records its ID with the shopper’s print locations.

**Preview boundary**:
The browser handles placement and temporary receipts using the built-in artwork collection. The storefront serves static files. Printful catalog images are displayed by the preview. Checkout, customer artwork uploads, and fulfillment actions are unavailable.

**Private print proof**:
The private owner editor keeps editable drafts in the browser. A verified placement can download a transparent PNG at the template size and 200 DPI density. The editor checks the detail in each raster source at its placed size, including art inside letters. The proof is separate from the compatible paid print workflow, which checks source resolution and accepts only its verified templates and layer types.
