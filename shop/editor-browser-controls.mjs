export async function selectAdjustment(page, name) {
  const panel = page.getByRole('region',{name:'Edit artwork'});
  if (!await panel.isVisible()) {
    await page.getByRole('button',{name:'Edit',exact:true}).click();
  }
  await panel.getByRole('button',{name,exact:true}).click();
}
