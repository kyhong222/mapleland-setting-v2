import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// 빌드 산출물(JS·CSS) 맨 위에 남기는 저작권 배너.
// `/*!`로 시작하는 주석은 압축기(esbuild·lightningcss)가 지우지 않는 legal comment다.
const BANNER = '/*! © 2026 메이플랜드 세팅 | https://item.mapleland.st | Unauthorized copying prohibited */'

export default defineConfig({
  plugins: [
    react(),
    {
      // rollupOptions.output.banner는 JS 청크에만 붙는다 → CSS까지 한 번에 붙이려고 번들 단계에서 직접 얹는다
      name: 'copyright-banner',
      apply: 'build',
      enforce: 'post',
      generateBundle(_, bundle) {
        for (const file of Object.values(bundle)) {
          if (file.type === 'chunk') {
            file.code = `${BANNER}\n${file.code}`
          } else if (file.fileName.endsWith('.css') && typeof file.source === 'string') {
            file.source = `${BANNER}\n${file.source}`
          }
        }
      },
    },
  ],
})
