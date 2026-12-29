import { createApp } from 'vue';
import { Quasar, Notify } from 'quasar';
import '@quasar/extras/mdi-v7/mdi-v7.css';
import 'quasar/src/css/index.sass';
import App from './App.vue';
import router from './router';
createApp(App).use(router).use(Quasar, { plugins: { Notify }, config: { dark: true } }).mount('#q-app');
