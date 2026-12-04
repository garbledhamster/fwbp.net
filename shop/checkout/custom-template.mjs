import {insertReservedOrder} from './orphan-retention.mjs';
import {readStockPrint} from './print-stock.mjs';
import {prepareCustomerPrint} from './customer-print.mjs';
// Printful's 12x16 DTG template, verified for Next Level 3600 #4874 front.
export const approvedTemplate=Object.freeze({variantId:4874,placement:'front',technique:'dtg',widthInches:12,heightInches:16,widthPixels:1800,heightPixels:2400,minDpi:150,zipSha256:'998bb55b9bd741ed4d62630d1415386a3f58010e311b2ba7c6554616c5b47a3e',pngSha256:'28f834b13177b509a06604b8efb16dc11fb5a17011084dbd84816867d7ad8ea1'});
export function createConfiguredCustomPrint(env,runtime) {
  if (env?.CUSTOMER_ART_CHECKOUT_ENABLED!=='true' || !runtime?.service || !runtime?.reserveUpload || !runtime?.reserveRender || !runtime?.consumeRender || !runtime?.composite || !runtime?.renders) return null;
  let supplied;try{supplied=JSON.parse(env.CUSTOMER_ART_TEMPLATE_JSON);}catch{return null;}
  if (!supplied || Object.keys(supplied).length!==Object.keys(approvedTemplate).length || Object.entries(approvedTemplate).some(([key,value])=>supplied[key]!==value)) return null;
  const template={...supplied,version:'printful-4874-dtg-front-'+supplied.pngSha256};
  return {insertOrder:input=>insertReservedOrder(env.CHECKOUT_DB,input),reserve:runtime.reserveUpload,reserveRender:runtime.reserveRender,consumeRender:runtime.consumeRender,prepare:input=>prepareCustomerPrint({...input,art:runtime.service,stock:id=>readStockPrint(id,env),template,composite:runtime.composite,renders:runtime.renders})};
}
