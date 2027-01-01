import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  canSubmitChatText,
  chatTextSize,
  chatTextIssue,
  parseChatText,
  replaceChatSelection,
  safeChatLink,
} from '../src/features/chat/chat-text.ts'

test('limited text formatting emits only explicit allowlisted tokens', () => {
  const blocks = parseChatText(
    '**Bold** *italic* ~~strike~~ `code`\n> Quote\n```\nplain <tag> code\n```',
    { markdown: true, links: false },
  )
  assert.deepEqual(blocks, [
    {
      kind: 'text',
      tokens: [
        { kind: 'bold', text: 'Bold' },
        { kind: 'text', text: ' ' },
        { kind: 'italic', text: 'italic' },
        { kind: 'text', text: ' ' },
        { kind: 'strike', text: 'strike' },
        { kind: 'text', text: ' ' },
        { kind: 'code', text: 'code' },
      ],
    },
    { kind: 'quote', tokens: [{ kind: 'text', text: 'Quote' }] },
    { kind: 'code', text: 'plain <tag> code' },
  ])
  assert.deepEqual(
    parseChatText('**literal** 👩‍💻', { markdown: false, links: true }),
    [{ kind: 'text', tokens: [{ kind: 'text', text: '**literal** 👩‍💻' }] }],
  )
})

test('links are explicit http(s) only, disabled link policy or unsupported syntax stays text', () => {
  assert.deepEqual(safeChatLink('https://example.test/path'), {
    href: 'https://example.test/path',
    domain: 'example.test',
  })
  assert.equal(safeChatLink('ftp://example.test'), null)
  assert.equal(safeChatLink('https://user@example.test'), null)
  assert.equal(safeChatLink('/relative'), null)
  assert.equal(safeChatLink('https://example.test/a b'), null)
  assert.deepEqual(
    parseChatText('[Reference](https://example.test)', {
      markdown: true,
      links: true,
    }),
    [
      {
        kind: 'text',
        tokens: [
          {
            kind: 'link',
            text: 'Reference',
            href: 'https://example.test/',
            domain: 'example.test',
          },
        ],
      },
    ],
  )
  for (const [input, links] of [
    ['[Reference](https://example.test)', false],
    ['![image](https://example.test)', true],
    ['<b>Raw tag</b>', true],
    ['[Not a web link](ftp://example.test)', true],
    ['https://example.test', true],
  ] as const) {
    assert.deepEqual(parseChatText(input, { markdown: true, links }), [
      { kind: 'text', tokens: [{ kind: 'text', text: input }] },
    ])
  }
})

test('composer limits count Unicode code points and independent bytes without silently truncating', () => {
  assert.deepEqual(chatTextSize('😀'), { characters: 1, bytes: 4 })
  assert.equal(canSubmitChatText('  ', 4000), false)
  assert.equal(canSubmitChatText('😀'.repeat(8000), 8000), true)
  assert.equal(canSubmitChatText('😀'.repeat(8001), 8000), false)
  assert.equal(canSubmitChatText('ok', 10000), false)
  assert.deepEqual(replaceChatSelection('Hello world', 6, 11, '**', '**'), {
    text: 'Hello **world**',
    selectionStart: 8,
    selectionEnd: 13,
  })
  assert.deepEqual(replaceChatSelection('Hello', 5, 5, '*', '*', 'text'), {
    text: 'Hello*text*',
    selectionStart: 6,
    selectionEnd: 10,
  })
})

test('composer rejects unsupported raw markup and control characters without changing the draft', () => {
  assert.equal(chatTextIssue('<b>raw</b>', 4000), 'unsupported')
  assert.equal(
    chatTextIssue('![image](https://example.test)', 4000),
    'unsupported',
  )
  assert.equal(
    chatTextIssue('text' + String.fromCharCode(0), 4000),
    'unsupported',
  )
  assert.equal(chatTextIssue('line 1\nline 2 👩‍💻', 4000), null)
  assert.equal(chatTextIssue(' ', 4000), 'empty')
  assert.equal(chatTextIssue('a'.repeat(257), 256), 'length')
})
