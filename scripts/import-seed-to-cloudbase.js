#!/usr/bin/env node

const fs = require('fs')
const path = require('path')
const { spawnSync } = require('child_process')

const ROOT = path.resolve(__dirname, '..')
const SEED_DIR = path.join(ROOT, 'database', 'seed')
const DEFAULT_ENV_ID = 'cloud1-d8g8virdbc88d96a0'
const COLLECTIONS = [
  'categories',
  'products',
  'skus',
  'presale_batches',
  'coupons',
  'shipping_templates',
  'member_levels',
  'banners',
  'articles',
  'settings',
  'admin_logs'
]

const DYNAMIC_COLLECTIONS = [
  'users',
  'addresses',
  'cart_items',
  'orders',
  'payments',
  'refunds',
  'giftcards',
  'giftcard_shares',
  'giftcard_logs',
  'user_coupons',
  'points_logs',
  'logistics',
  'aftersales',
  'reviews'
]

function parseArgs(argv) {
  const args = { envId: DEFAULT_ENV_ID, collections: COLLECTIONS }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--env-id' && argv[i + 1]) {
      args.envId = argv[i + 1]
      i += 1
    } else if (arg === '--collections' && argv[i + 1]) {
      args.collections = argv[i + 1].split(',').map(item => item.trim()).filter(Boolean)
      i += 1
    }
  }
  return args
}

function readJsonLines(collection) {
  const file = path.join(SEED_DIR, `${collection}.json`)
  const raw = fs.readFileSync(file, 'utf8')
  return raw
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean)
    .map(line => JSON.parse(line))
}

function buildUpsertCommand(collection, docs) {
  return [{
    TableName: collection,
    CommandType: 'UPDATE',
    Command: JSON.stringify({
      update: collection,
      updates: docs.map(doc => {
        if (!doc._id) throw new Error(`${collection} seed document is missing _id`)
        const { _id, ...rest } = doc
        return {
          q: { _id },
          u: {
            $set: rest,
            $setOnInsert: { _id }
          },
          upsert: true
        }
      })
    })
  }]
}

function buildCountCommand(collection) {
  return [{
    TableName: collection,
    CommandType: 'COMMAND',
    Command: JSON.stringify({
      count: collection,
      query: {}
    })
  }]
}

function buildInitCollectionCommand(collection) {
  const initId = `${collection}_initialized`
  return [
    {
      TableName: collection,
      CommandType: 'INSERT',
      Command: JSON.stringify({
        insert: collection,
        documents: [{
          _id: initId,
          __init: true,
          createdAt: new Date().toISOString()
        }]
      })
    },
    {
      TableName: collection,
      CommandType: 'DELETE',
      Command: JSON.stringify({
        delete: collection,
        deletes: [{ q: { _id: initId }, limit: 1 }]
      })
    }
  ]
}

function runTcb(envId, command) {
  const result = spawnSync('tcb', [
    'db',
    'nosql',
    'execute',
    '--env-id',
    envId,
    '--json',
    '--command',
    JSON.stringify(command)
  ], {
    cwd: ROOT,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe']
  })

  if (result.status !== 0) {
    const message = [result.stdout, result.stderr].filter(Boolean).join('\n')
    throw new Error(message || `tcb exited with code ${result.status}`)
  }

  const output = result.stdout.trim()
  const jsonStart = output.indexOf('{')
  return jsonStart >= 0 ? JSON.parse(output.slice(jsonStart)) : null
}

function readCountResult(result) {
  const first = result && result.data && result.data.results && result.data.results[0] && result.data.results[0][0]
  const value = first && first.n
  if (value && value.$numberInt != null) return Number(value.$numberInt)
  if (value && value.$numberLong != null) return Number(value.$numberLong)
  if (typeof value === 'number') return value
  return 0
}

function main() {
  const args = parseArgs(process.argv.slice(2))
  console.log(`Importing seed data to env ${args.envId}`)

  args.collections.forEach(collection => {
    const docs = readJsonLines(collection)
    runTcb(args.envId, buildUpsertCommand(collection, docs))
    const count = readCountResult(runTcb(args.envId, buildCountCommand(collection)))
    console.log(`${collection}: upserted ${docs.length}, cloud count ${count}`)
  })

  DYNAMIC_COLLECTIONS.forEach(collection => {
    runTcb(args.envId, buildInitCollectionCommand(collection))
    console.log(`${collection}: initialized dynamic collection`)
  })
}

main()
