// Inlines packages/engine/src/engine.js into src/index.src.html -> index.html (single self-contained page)
const fs = require('fs');
const engine = fs.readFileSync(__dirname + '/packages/engine/src/engine.js', 'utf8');
const html = fs.readFileSync(__dirname + '/src/index.src.html', 'utf8');
if (!html.includes('/*ENGINE*/')) throw new Error('placeholder missing');
fs.writeFileSync(__dirname + '/index.html', html.replace('/*ENGINE*/', () => engine));
console.log('Built index.html');
