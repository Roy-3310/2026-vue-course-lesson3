import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  // GitHub Pages 的網址是 https://<帳號>.github.io/<repo 名稱>/，不在網域根目錄，
  // 所以打包後的檔案路徑要設定 base，否則 JS / CSS 會載入失敗（空白頁）。
  // 使用相對路徑 './'：不管 repo 叫什麼名字都能正常載入（本專案沒有使用 history 路由）
  base: './',
  plugins: [vue()],
})
