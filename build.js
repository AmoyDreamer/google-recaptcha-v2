// Minify only the public entry. Keep ES5 syntax for the browser script.
const fs = require('node:fs');
const { minify } = require('uglify-js');

function build() {
    const result = minify(fs.readFileSync('src/index.js', 'utf8'), {
        compress: { arrows: false }
    });
    if (result.error) throw result.error;
    fs.writeFileSync('index.js', result.code + '\n');
}

build();
if (process.argv.includes('--watch')) {
    fs.watch('src', (event, file) => {
        if (!file || file === 'index.js') {
            try { build(); } catch (error) { console.error(error); }
        }
    });
}
