import test from 'node:test'
import assert from 'node:assert/strict'
import {
  coverCrop,
  coverHeight,
  coverWidth,
  supportedCoverHeader,
  validCoverSource,
} from '../src/features/account/components/profile-cover-crop.ts'

test('profile cover pan and zoom always stay within exact 6:1 source crop', () => {
  for (const [width, height] of [
    [1440, 240],
    [900, 900],
    [4000, 1000],
    [500, 2000],
  ]) {
    for (const zoom of [1, 1.9, 3]) {
      for (const offset of [0, 50, 100]) {
        const crop = coverCrop(width, height, zoom, offset, offset)
        assert.ok(
          crop.sx >= 0 &&
            crop.sy >= 0 &&
            crop.sx + crop.sw <= width + 0.00001 &&
            crop.sy + crop.sh <= height + 0.00001,
        )
        assert.ok(
          Math.abs(crop.sw / crop.sh - coverWidth / coverHeight) < 0.00001,
        )
      }
    }
  }
})
test('profile cover source bounds and recognized raster headers', () => {
  assert.equal(validCoverSource(6000, 4000), true)
  assert.equal(validCoverSource(6000, 6000), false)
  assert.equal(validCoverSource(6010, 200), false)
  assert.equal(validCoverSource(0, 10), false)
  assert.equal(supportedCoverHeader(new Uint8Array([0xff, 0xd8, 0xff])), true)
  assert.equal(
    supportedCoverHeader(new Uint8Array([0x89, 80, 78, 71, 13, 10, 26, 10])),
    true,
  )
  assert.equal(
    supportedCoverHeader(new TextEncoder().encode('RIFF1234WEBP')),
    true,
  )
  assert.equal(supportedCoverHeader(new TextEncoder().encode('<svg />')), false)
})
