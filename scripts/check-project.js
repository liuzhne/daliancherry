#!/usr/bin/env node

const fs = require('fs')
const path = require('path')
const { spawnSync } = require('child_process')

const ROOT = path.resolve(__dirname, '..')

function walk(dir, matcher, out = []) {
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name)
    const stat = fs.statSync(full)
    if (stat.isDirectory()) {
      walk(full, matcher, out)
    } else if (matcher(full)) {
      out.push(full)
    }
  }
  return out
}

function runNodeCheck(file) {
  const result = spawnSync(process.execPath, ['--check', file], {
    cwd: ROOT,
    encoding: 'utf8'
  })
  if (result.status !== 0) {
    throw new Error([`node --check failed: ${path.relative(ROOT, file)}`, result.stderr].filter(Boolean).join('\n'))
  }
}

function parseJson(file) {
  JSON.parse(fs.readFileSync(file, 'utf8'))
}

function parseJsonLines(file) {
  fs.readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean)
    .forEach((line, index) => {
      try {
        JSON.parse(line)
      } catch (e) {
        throw new Error(`${path.relative(ROOT, file)}:${index + 1} ${e.message}`)
      }
    })
}

function main() {
  const jsFiles = [
    ...walk(path.join(ROOT, 'cloudfunctions'), file => file.endsWith('.js')),
    ...walk(path.join(ROOT, 'miniprogram'), file => file.endsWith('.js')),
    ...walk(path.join(ROOT, 'scripts'), file => file.endsWith('.js') && path.basename(file) !== 'check-project.js')
  ]
  jsFiles.forEach(runNodeCheck)

  parseJson(path.join(ROOT, 'miniprogram', 'app.json'))
  parseJson(path.join(ROOT, 'project.config.json'))

  walk(path.join(ROOT, 'database', 'seed'), file => file.endsWith('.json')).forEach(parseJsonLines)
  console.log(`ok: checked ${jsFiles.length} JS files and seed JSONL`)
}

main()
