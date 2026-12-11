/** Oil voucher is a source of cash, never an additional collection. */
export const OIL_INVOICE_AMOUNT=20;
export function oilInvoiceTotals(rows:readonly {collection_source?:string|null;cash_paid:number}[]){
 const oil=rows.filter(r=>r.collection_source==="oil_invoice");
 return {cars:oil.length,cash:oil.reduce((s,r)=>s+Math.round(Number(r.cash_paid)*100),0)/100};
}
export function directCash(total:number,oil:number){return (Math.round(total*100)-Math.round(oil*100))/100;}
