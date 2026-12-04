import '@fontsource-variable/geist'
import '@fontsource-variable/jetbrains-mono'
import { createApp } from 'vue'
import App from './App.vue'
import router from './router/index.js'
import { initConfig } from './utils/config.js'
import './styles/main.css'

initConfig()

const app = createApp(App)
app.use(router)
app.mount('#app')
