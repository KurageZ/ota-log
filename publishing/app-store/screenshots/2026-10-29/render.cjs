const { chromium } = require('/Users/harold/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const path = require('path');
const fs = require('fs');

const root = __dirname;
const slides = [
  ['01-tags', 'blue', '艺人标签', '把喜欢的艺人，', '归在一起。', '按标签回顾活动、拍立得与点滴足迹'],
  ['02-poses', 'rose', '拍切姿势', '拍切灵感，', '随时收藏。', '收集喜欢的姿势，随机抽一张'],
  ['03-batch', 'night', '切册整理', '整理切册，', '更轻松。', '多选拍立得，批量编辑信息'],
];
(async () => {
  const browser = await chromium.launch({executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true});
  const page = await browser.newPage({viewport:{width:1320,height:2868}, deviceScaleFactor:1});
  const css = fs.readFileSync(path.join(root, '../2026-09-09/templates/slide.css'), 'utf8');
  const results = [];
  for (let i=0; i<slides.length; i++) {
    const [name,theme,category,line1,line2,subtitle] = slides[i];
    const screen = 'data:image/png;base64,' + fs.readFileSync(path.join(root, 'raw/iphone', name+'.png')).toString('base64');
    const icon = 'data:image/png;base64,' + fs.readFileSync(path.join(root, 'assets/app-icon.png')).toString('base64');
    await page.setContent(`<style>${css}</style><body class="iphone ${theme}"><div class="orb"></div><div class="masthead"><div class="brand"><img src="${icon}"><span>ota log</span></div><span class="category">${category}</span></div><div class="copy"><h1><span>${line1}</span><span>${line2}</span></h1><p>${subtitle}</p></div><div class="device-shell"><img class="screen" src="${screen}"></div><footer><span>YOUR LIVE. YOUR MEMORIES.</span><span>0${i+1} / 03</span></footer></body>`);
    await page.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.images].map(image => image.decode())); });
    const boxes = await page.evaluate(() => Object.fromEntries(['.masthead','.copy','.device-shell','footer'].map(s => { const r=document.querySelector(s).getBoundingClientRect(); return [s,{x:r.x,y:r.y,right:r.right,bottom:r.bottom}]; })));
    if (Object.values(boxes).some(b => b.x < 0 || b.y < 0 || b.right > 1320 || b.bottom > 2868) || boxes['.copy'].bottom >= boxes['.device-shell'].y || boxes['.device-shell'].bottom >= boxes.footer.y) throw new Error(`Layout overflow: ${name} ${JSON.stringify(boxes)}`);
    await page.screenshot({path:path.join(root,'ready/zh-Hans/iphone',name+'.png')});
    results.push({name,boxes});
  }
  fs.writeFileSync(path.join(root,'qa/layout.json'),JSON.stringify(results,null,2));
  await browser.close();
})();
