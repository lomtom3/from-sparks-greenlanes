const mix = require('laravel-mix');

mix.js('src/js/main.js', 'js')
    .js('src/js/journal-page.js', 'js')
    .sass('src/scss/styles.scss', 'css')
    .setPublicPath('web/dist')
    .options({ processCssUrls: false });

// Log when compilation starts and ends
mix.then(() => {
    console.log('Compilation finished.');
});

console.log('Compiling JS and SCSS files...');
