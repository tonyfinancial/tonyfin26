import {clientLogo} from './logo'
import {business} from './business'
import { jsPDF } from 'jspdf'
import { account, money, makeSchedule, cents, today, type Loan, type Paid } from './finance.mjs'
import {frequencies,type Quote} from './options.mjs'
import type {ContractDetails} from '../pages/ContractDraft'

export function contractPDF(f:Loan,d:ContractDetails){
 const doc=page('Contrato - BORRADOR');let y=62
 y=text(doc,'PLANTILLA PARA REVISIÓN. No es una aprobación, firma electrónica ni contrato final.',y)
 y=text(doc,`Vendedor: ${d.seller}`,y);y=text(doc,`Comprador: ${d.buyer}`,y);y=text(doc,`Domicilio del comprador: ${d.buyerAddress||'Pendiente'}`,y)
 y=text(doc,`Vehículo: ${d.vehicle||'Pendiente'} | VIN: ${d.vin||'Pendiente'}`,y)
 y=text(doc,`Lugar y fecha: ${d.place} | ${d.date} | Expediente: ${f.id}`,y)
 const rows=f.repayment_schedule?.length?f.repayment_schedule:makeSchedule(f.principal,f.annual_rate,f.term_months,f.payment_frequency??'mensual',f.start_date),total=rows.reduce((sum,r)=>sum+cents(r.amount),0)/100
 y=text(doc,`Precio: ${money.format((cents(f.principal)+cents(f.down_payment??0))/100)} | Enganche: ${money.format(f.down_payment??0)} | Capital: ${money.format(f.principal)}`,y)
 y=text(doc,`Tasa nominal anual: ${f.annual_rate}% | Plazo: ${f.term_months} meses | Frecuencia: ${frequencies.find(x=>x.value===f.payment_frequency)?.label??'Mensual'}`,y)
 y=text(doc,`Intereses programados: ${money.format((cents(total)-cents(f.principal))/100)} | Total de cuotas: ${money.format(total)} | Total con enganche: ${money.format((cents(total)+cents(f.down_payment??0))/100)}`,y)
 y=text(doc,'CONDICIONES A REVISAR',y+4);y=text(doc,d.clauses.trim()||'PENDIENTE: agregar las cláusulas y avisos revisados antes de preparar una versión para firma. Esta plantilla no determina cargos, penalidades, garantías ni derechos de recuperación.',y)
 if(y>225){doc.addPage();y=22}y=text(doc,'ESPACIOS PARA FIRMA MANUSCRITA EN LA VERSIÓN FINAL REVISADA',y+6);y=text(doc,'Vendedor: __________________________________  Fecha: ______________',y+10);text(doc,'Comprador: _________________________________  Fecha: ______________',y+10)
 doc.addPage();y=22;y=text(doc,'ANEXO: CALENDARIO PROGRAMADO - BORRADOR',y)
 for(const r of rows)y=text(doc,`${r.number}. ${r.due} | Cuota ${money.format(r.amount)} | Capital ${money.format(r.principal)} | Interés ${money.format(r.interest)}`,y)
 footers(doc);return doc
}

function page(title:string){
 const doc=new jsPDF();doc.setProperties({title,author:'Tony Financial'});doc.addImage(clientLogo,'PNG',14,10,24,24);doc.setTextColor(23,101,67);doc.setFont('helvetica','bold');doc.setFontSize(15);doc.text(business.name.toUpperCase(),44,18);doc.setFont('helvetica','normal');doc.setFontSize(9);doc.setTextColor(23,33,43);doc.text(business.address,44,25);doc.text(`Tel. ${business.phone} | ${business.email}`,44,31);doc.setDrawColor(204,225,215);doc.line(14,37,196,37);doc.setTextColor(23,33,43);doc.setFontSize(19);doc.text(title,14,49);doc.setFont('helvetica','normal');doc.setFontSize(10);return doc
}
function text(doc:jsPDF,value:string,y:number,width=182){const lines:string[]=doc.splitTextToSize(value,width);for(const line of lines){if(y>270){doc.addPage();y=20}doc.text(line,14,y);y+=5}return y+3}
function footers(doc:jsPDF){const pages=doc.getNumberOfPages();for(let n=1;n<=pages;n++){doc.setPage(n);doc.setFont('helvetica','normal');doc.setFontSize(8);doc.setTextColor(100);doc.text(`Tony Financial - Página ${n} de ${pages}`,14,286)}}
export function quotationPDF(q:Quote,details:{client?:string;vehicle?:string}={}){
 const rows=makeSchedule(q.principal,q.annual_rate,q.term_months,q.payment_frequency,q.start_date)
 if(!rows.length)throw new Error('Condiciones de cotización inválidas')
 const doc=page('Cotización de financiamiento');let y=61
 y=text(doc,`Emitida: ${today()} | Moneda: USD`,y)
 if(details.client?.trim())y=text(doc,`Cliente: ${details.client.trim().slice(0,160)}`,y)
 if(details.vehicle?.trim())y=text(doc,`Vehículo: ${details.vehicle.trim().slice(0,160)}`,y)
 y=text(doc,`Precio del vehículo: ${money.format((cents(q.principal)+cents(q.down_payment))/100)} | Enganche: ${money.format(q.down_payment)}`,y)
 y=text(doc,`Capital financiado: ${money.format(q.principal)} | Tasa anual: ${q.annual_rate}%`,y)
 y=text(doc,`Plazo: ${q.term_months} meses | Frecuencia: ${frequencies.find(f=>f.value===q.payment_frequency)?.label}`,y)
 y=text(doc,`Inicio: ${q.start_date} | Número de cuotas: ${rows.length}`,y)
 y=text(doc,`Cuota habitual: ${money.format(q.payment)} | Última cuota: ${money.format(q.lastPayment)}`,y)
 y=text(doc,`Intereses: ${money.format(q.interest)} | Total de cuotas: ${money.format(q.total)}`,y)
 y=text(doc,`Total a pagar con enganche: ${money.format(q.totalWithDown)}`,y)
 y=text(doc,'Cotización informativa. No constituye un contrato ni confirma una aprobación. No incluye cargos ni penalidades. Interés sobre saldo con 52, 26 o 12 períodos anuales; cada 14 días no equivale a dos veces al mes. La última cuota ajusta centavos.',y)
 const widths=[15,32,34,34,32,35]
 const row=(values:string[],header=false)=>{let x=14;doc.setFont('helvetica',header?'bold':'normal');doc.setFontSize(9);doc.setTextColor(23,33,43);if(header){doc.setFillColor(232,245,238);doc.rect(14,y-5,182,9,'F')}values.forEach((v,i)=>{if(i<2)doc.text(v,x+2,y);else doc.text(v,x+widths[i]-2,y,{align:'right'});x+=widths[i]});doc.setDrawColor(225);doc.line(14,y+3,196,y+3);y+=9}
 const header=()=>{doc.setFont('helvetica','bold');doc.setFontSize(11);doc.text('Calendario de pagos',14,y);y+=10;row(['Cuota','Vencimiento','Importe','Capital','Interés','Saldo'],true)}
 y+=5;if(y>245){doc.addPage();y=20}header();let balance=cents(q.principal)
 for(const r of rows){if(y>269){doc.addPage();y=20;header()}balance-=cents(r.principal);row([String(r.number),r.due,money.format(r.amount),money.format(r.principal),money.format(r.interest),money.format(Math.max(0,balance)/100)])}
 footers(doc);return doc
}
export function receiptPDF(p:Paid,f:Loan){
 const doc=page('Recibo de pago');let y=62
 y=text(doc,`Cliente: ${f.clients?.full_name??''}`,y);y=text(doc,`Folio: ${p.id??''}`,y);y=text(doc,`Contrato: ${f.id}`,y);y=text(doc,`Fecha: ${p.paid_at}`,y)
 if(y>240){doc.addPage();y=20}doc.setFillColor(232,245,238);doc.roundedRect(14,y,182,24,2,2,'F');doc.setFontSize(22);doc.setTextColor(23,101,67);doc.text(money.format(p.amount),20,y+16);y+=36;doc.setFontSize(10);doc.setTextColor(23,33,43)
 y=text(doc,`Método: ${p.method??''}`,y);y=text(doc,`Referencia: ${p.reference||'Sin referencia'}`,y);text(doc,'Este recibo acredita únicamente el pago registrado indicado. El enganche se registra por separado.',y+8);footers(doc);return doc
}
export function statementPDF(f:Loan,p:Paid[]){
 const doc=page('Estado de cuenta'),a=account(f,p);let y=62
 y=text(doc,`Cliente: ${f.clients?.full_name??''}`,y);y=text(doc,`Contrato: ${f.id}`,y)
 y=text(doc,`Capital: ${money.format(f.principal)} | Total programado: ${money.format(a.total)}`,y)
 y=text(doc,`Pagado: ${money.format(a.paid)} | Saldo pendiente: ${money.format(a.balance)}`,y)
 y=text(doc,f.terms_version===2?'Interés sobre saldo con cuotas fijas.':'Contrato anterior: saldo de capital; revisar condiciones de intereses.',y)
 const widths=[14,34,44,44,46],head=['Cuota','Vencimiento','Importe','Aplicado','Pendiente']
 const row=(values:string[],header=false)=>{let x=14;doc.setFont('helvetica',header?'bold':'normal');doc.setFontSize(9);if(header){doc.setFillColor(232,245,238);doc.rect(14,y-5,182,9,'F')}values.forEach((v,i)=>{doc.text(v,x+2,y);x+=widths[i]});doc.setDrawColor(225);doc.line(14,y+3,196,y+3);y+=9}
 y+=6;if(y>260){doc.addPage();y=20}row(head,true)
 for(const r of a.rows){if(y>270){doc.addPage();y=20;row(head,true)}row([String(r.number),r.due,money.format(r.amount),money.format(r.paid),money.format(r.pending)])}
 footers(doc);return doc
}
