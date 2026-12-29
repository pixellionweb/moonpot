import { createRouter, createWebHashHistory } from 'vue-router';
import MoonPotPage from '../pages/MoonPotPage.vue';
import HistoryPage from '../pages/HistoryPage.vue';
import TransparencyPage from '../pages/TransparencyPage.vue';

export default createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', component: MoonPotPage },
    { path: '/history', component: HistoryPage },
    { path: '/transparency', component: TransparencyPage }
  ]
});
