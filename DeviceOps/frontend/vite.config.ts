import { defineConfig } from 'vite'
export default defineConfig({build:{outDir:'../static'},server:{proxy:{'/api':'http://127.0.0.1:8765'}}})
