const { configure } = require('quasar/wrappers');
module.exports = configure(() => ({
  boot: [], css: ['app.scss'], extras: ['mdi-v7'],
  build: { publicPath: process.env.VITE_PUBLIC_PATH || '/', target: { browser: ['es2022'], node: 'node20' }, vueRouterMode: 'hash' },
  framework: { config: { dark: true, brand: { primary:'#f59e0b', secondary:'#fed714', accent:'#f58932', dark:'#010101', positive:'#45d483', negative:'#ff647c' } }, plugins: ['Notify'] }
}));
