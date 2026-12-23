// node prototype/src/build.js -> prototype/orchard.html (one self-contained page)
const fs = require('fs'), path = require('path'), rd = f => fs.readFileSync(path.join(__dirname, f), 'utf8');
let out = rd('page.html'); for (const k of ['rules', 'view', 'audio', 'play']) out = out.replace(`/*@${k.toUpperCase()}*/`, () => rd(k + '.js'));
new Function(out.split('<script>')[1].split('</script>')[0]);   // stops here on a syntax error
fs.writeFileSync(path.join(__dirname, '../orchard.html'), out); console.log('built', out.length);
