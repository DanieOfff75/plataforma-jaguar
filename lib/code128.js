const PATTERNS = [
  '212222','222122','222221','121223','121322','131222','122213','122312','132212','221213','221312','231212',
  '112232','122132','122231','113222','123122','123221','223211','221132','221231','213212','223112','312131',
  '311222','321122','321221','312212','322112','322211','212123','212321','232121','111323','131123','131321',
  '112313','132113','132311','211313','231113','231311','112133','112331','132131','113123','113321','133121',
  '313121','211331','231131','213113','213311','213131','311123','311321','331121','312113','312311','332111',
  '314111','221411','431111','111224','111422','121124','121421','141122','141221','112214','112412','122114',
  '122411','142112','142211','241211','221114','413111','241112','134111','111242','121142','121241','114212',
  '124112','124211','411212','421112','421211','212141','214121','412121','111143','111341','131141','114113',
  '114311','411113','411311','113141','114131','311141','411131','211412','211214','211232','2331112'
];

export function code128Patterns(value) {
  const text = String(value ?? '').trim();
  if (!text || text.length > 80 || [...text].some(char => {
    const code = char.charCodeAt(0);
    return code < 0x20 || code > 0x7e;
  })) throw new Error('El código de barras requiere texto ASCII imprimible de 1 a 80 caracteres.');
  const numericC = text.length >= 2 && text.length <= 80 && text.length % 2 === 0 && [...text].every(char => char >= '0' && char <= '9');
  const data = numericC ? Array.from({length:text.length/2},(_,i)=>Number(text.slice(i*2,i*2+2))) : Array.from(text,char=>char.charCodeAt(0)-32);
  const values = [numericC ? 105 : 104,...data];
  const checksum = values.reduce((sum,item,index)=>sum+item*(index||1),0)%103;
  return [...values,checksum,106].map(value=>PATTERNS[value]);
}
export function drawCode128(page,value,{x,y,width,height,color,moduleWidthMm}={}) {
  const patterns=code128Patterns(value),quiet=10;
  const modules=patterns.reduce((sum,p)=>sum+[...p].reduce((n,d)=>n+Number(d),0),quiet*2);
  const unit=moduleWidthMm==null?width/modules:moduleWidthMm*72/25.4;
  const requiredWidth=modules*unit;
  if(width!=null&&requiredWidth>width+0.01)throw new Error('El código Code 128 no cabe con el módulo solicitado. Usa una referencia más corta o amplía el área.');
  let cursor=x+quiet*unit;
  for(const pattern of patterns){let bar=true;for(const digit of pattern){const span=Number(digit)*unit;if(bar)page.drawRectangle({x:cursor,y,width:span,height,color});cursor+=span;bar=!bar;}}
  return {x,y,width:requiredWidth,height,moduleWidth:unit};
}
export function code128Svg(value,{height=56,moduleWidth=2,quiet=10}={}) {
  const patterns=code128Patterns(value);
  const modules=patterns.reduce((sum,p)=>sum+[...p].reduce((n,d)=>n+Number(d),0),quiet*2);
  let cursor=quiet;const bars=[];
  for(const pattern of patterns){let bar=true;for(const digit of pattern){const span=Number(digit);if(bar)bars.push('<rect x="'+cursor+'" y="0" width="'+span+'" height="'+height+'"/>');cursor+=span;bar=!bar;}}
  const label=String(value).replace(/[&<>"]/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[char]));
  return '<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Código de barras '+label+'" viewBox="0 0 '+modules+' '+height+'" width="'+(modules*moduleWidth)+'" height="'+height+'" shape-rendering="crispEdges"><rect width="'+modules+'" height="'+height+'" fill="#fff"/><g fill="#101827">'+bars.join('')+'</g></svg>';
}
