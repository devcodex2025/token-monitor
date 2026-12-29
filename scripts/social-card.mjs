import { chromium } from 'playwright-core';
import { readFile } from 'node:fs/promises';

const logo = (await readFile('public/pump-monitor-logo-opt.png')).toString('base64');
const browser = await chromium.launch({channel:'chrome'});
try {
  const page = await browser.newPage({viewport:{width:1200,height:630}});
  await page.setContent(`<style>
  body{margin:0;overflow:hidden;background:radial-gradient(ellipse at 85% 50%,#10483f,transparent 53%),#0a1018;color:#f5f8ff;font-family:Arial,sans-serif}
  aside{position:absolute;inset:0;background:radial-gradient(#abffe655 1px,transparent 1.5px) 0 0/21px 21px;mask-image:linear-gradient(90deg,transparent 40%,black)}
  main{position:absolute;top:78px;left:78px}
  header{display:flex;align-items:center;gap:18px;font-size:42px;font-weight:700;letter-spacing:-2px}
  h1{font-size:86px;line-height:1.03;letter-spacing:-5px;margin:76px 0 29px}
  span{color:#63edc2}
  p{font-size:31px;line-height:1.35;letter-spacing:-.65px;color:#bfcedc}
  svg{position:absolute;left:648px;top:55px}
  </style><aside></aside>
  <main><header><img width="90" src="data:image/png;base64,${logo}">Token Monitor</header>
  <h1>Build a Solana<br><span>portfolio.</span></h1>
  <p>Choose tokens with AI.<br>Track prices in real time.</p></main>
  <svg width="520" height="520" viewBox="-260 -260 520 520">
  <defs><linearGradient id="mint" x2=".9" y2=".8"><stop stop-color="#dbfff3"/><stop offset=".5" stop-color="#65ffcf"/><stop offset="1" stop-color="#18af88"/></linearGradient></defs>
  ${[244,226,126].map(r=>`<circle r="${r}" fill="none" stroke="#99ffdc55" stroke-dasharray="${r===226?'2 9':'none'}"/>`).join('')}
  ${Array.from({length:24},(_,i)=>`<path d="M0 -244v10" stroke="#cefffca0" stroke-width="2" transform="rotate(${i*15})"/>`).join('')}
  ${Array.from({length:18},(_,i)=>`<g transform="translate(0 ${17-i}) rotate(-88)" fill="none" stroke-width="64">
  ${[['url(#mint)','#147661',60,0],['#b2c8e0','#465c76',23,62],['#ff9955','#ad5126',11,87]].map(([color,side,n,start])=>`<circle r="176" pathLength="100" stroke="${i===17?color:side}" stroke-dasharray="${n} 100" stroke-dashoffset="-${start}"/>`).join('')}</g>`).join('')}
  <g transform="translate(-76 -59)" fill="url(#mint)">
  <path d="M28 0H152L124 29H0ZM0 44H124L152 73H28ZM28 88H152L124 117H0Z"/></g></svg>`);
  await page.screenshot({path:'public/social-card.png'});
} finally { await browser.close(); }
