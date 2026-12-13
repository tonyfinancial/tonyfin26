import QRCode from 'qrcode'
import {publicInstallUrl} from '../src/lib/business.ts'
await QRCode.toFile('public/qr-instalar.png',publicInstallUrl,{type:'png',width:640,margin:4,errorCorrectionLevel:'M',color:{dark:'#10241f',light:'#ffffff'}})
console.log('QR actualizado: '+publicInstallUrl)
