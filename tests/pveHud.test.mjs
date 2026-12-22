import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildSync } from 'esbuild'
import { createRequire } from 'node:module'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

const bundle = buildSync({
  entryPoints: ['src/components/PveHud.tsx'], format: 'cjs', bundle: true, write: false,
  packages: 'external', loader: { '.css': 'empty' }, define: { 'import.meta.env': '{}' },
}).outputFiles[0].text
const mod = {}
new Function('module', 'require', 'window', bundle)(mod, createRequire(import.meta.url), {
  location: {href:'https://example.test/app/play'}
})
const render = game => renderToStaticMarkup(createElement(mod.exports.PveHud, {
  game: {difficulty: 0, gameProgress: 4, ...game}, banner: '轮到你了'
}))

test('图书馆按服务端目标计数，并标记进度事件', () => {
  const html = render({mapId:82016, clues:{1001:{state:2},1002:{state:1}}, clueNum:0})
  assert.match(html, /线索\s+1\/2/)
  assert.match(html, /进度 4 异变茶壶/)
  assert.match(html, /进度 7 恐怖监视/)
})

test('园林分支事件只有收到延迟进度才进入时间轴', () => {
  const game = {mapId:82015, mapMissions:{320810:{missionState:1},320830:{missionState:3}}}
  assert.match(render(game), /任务\s+0\/1/)
  assert.doesNotMatch(render(game), /无彩|孔雀之舞/)
  assert.match(render({...game,delayProgressMapEvent:{32085:6}}), /进度 6 无彩/)
})
