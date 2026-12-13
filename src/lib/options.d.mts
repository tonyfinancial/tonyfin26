export const frequencies:{value:string;label:string}[]
export const terms:number[]
export type Quote={principal:number;down_payment:number;annual_rate:number;term_months:number;payment_frequency:string;start_date:string;count:number;payment:number;lastPayment:number;total:number;interest:number;totalWithDown:number;firstDue:string;lastDue:string}
export function optionFor(input:{price:string|number;downPayment:string|number;rate:string|number;months:string|number;startDate:string},frequency:string):Quote|null
