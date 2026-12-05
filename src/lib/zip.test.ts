import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildStoreZip } from '@/lib/zip'

describe('buildStoreZip', () => {
  it('writes a standards-compliant PKZIP archive with unique filenames and valid CRCs', () => {
    const first = new TextEncoder().encode('hello living room')
    const second = new TextEncoder().encode('second balcony image')
    const third = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4])

    const archive = buildStoreZip(
      [
        { name: 'living-room.jpg', bytes: first },
        { name: 'living-room.jpg', bytes: second },
        { name: '/nested/bath.jpg', bytes: third },
      ],
      new Date('2026-12-05T10:30:00Z'),
    )

    const dir = mkdtempSync(join(tmpdir(), 'kivilo-zip-'))
    try {
      const zipPath = join(dir, 'bundle.zip')
      writeFileSync(zipPath, archive)
      const jsonOut = execFileSync(
        'python3',
        [
          '-c',
          [
            'import json, zipfile, sys',
            'with zipfile.ZipFile(sys.argv[1]) as z:',
            '    assert z.testzip() is None',
            '    print(json.dumps({n: z.read(n).hex() for n in z.namelist()}))',
          ].join('\n'),
          zipPath,
        ],
        { encoding: 'utf8' },
      )
      const extracted = JSON.parse(jsonOut) as Record<string, string>
      expect(Object.keys(extracted)).toEqual([
        'living-room.jpg',
        'living-room-2.jpg',
        'nested-bath.jpg',
      ])
      expect(Buffer.from(extracted['living-room.jpg'], 'hex')).toEqual(Buffer.from(first))
      expect(Buffer.from(extracted['living-room-2.jpg'], 'hex')).toEqual(Buffer.from(second))
      expect(Buffer.from(extracted['nested-bath.jpg'], 'hex')).toEqual(Buffer.from(third))
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('produces a valid empty archive when zero entries are passed', () => {
    const emptyZip = buildStoreZip([])
    expect(emptyZip.byteLength).toBe(22)
    const dir = mkdtempSync(join(tmpdir(), 'kivilo-empty-zip-'))
    try {
      const zipPath = join(dir, 'empty.zip')
      writeFileSync(zipPath, emptyZip)
      const count = execFileSync(
        'python3',
        ['-c', 'import zipfile, sys; print(len(zipfile.ZipFile(sys.argv[1]).namelist()))', zipPath],
        { encoding: 'utf8' },
      ).trim()
      expect(count).toBe('0')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
