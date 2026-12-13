// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { parseM3U, parsePLS, parseXSPF, parsePlaylist } from './playlists'
import { readLibrary, recordHistory, savePosition, toggleFavorite, removeHistory, removeFavorite } from './library'

const base = 'https://media.example.com/lists/main.m3u'

describe('playlist parsing', () => {
  it('parses M3U metadata and resolves relative media URLs', () => {
    const result = parseM3U('#EXTM3U\n#EXTINF:125,Episode One\n../video/one.mp4', base)
    expect(result).toEqual([{ title: 'Episode One', url: 'https://media.example.com/video/one.mp4', duration: 125 }])
  })

  it('rejects unsafe and credential-bearing media URLs', () => {
    const result = parseM3U('#EXTM3U\njavascript:alert(1)\nhttps://user:pass@media.example.com/secret.mp4\nhttps://media.example.com/ok.mp4', base)
    expect(result).toHaveLength(1)
    expect(result[0].url).toBe('https://media.example.com/ok.mp4')
  })

  it('parses PLS entries in numeric order with titles and durations', () => {
    const result = parsePLS('[playlist]\nFile2=two.mp3\nTitle2=Second\nLength2=42\nFile1=one.mp3\nTitle1=First', base)
    expect(result.map((entry) => entry.title)).toEqual(['First', 'Second'])
    expect(result[1].duration).toBe(42)
  })

  it('parses XSPF namespaced XML and converts duration milliseconds to seconds', () => {
    const xml = '<playlist xmlns="http://xspf.org/ns/0/"><trackList><track><location>../audio/song.mp3</location><title>Song</title><creator>Artist</creator><duration>90000</duration></track></trackList></playlist>'
    expect(parseXSPF(xml, base)).toEqual([{
      title: 'Song', creator: 'Artist', url: 'https://media.example.com/audio/song.mp3', duration: 90,
    }])
  })

  it('rejects malformed XSPF XML', () => {
    expect(() => parseXSPF('<playlist><track>', base)).toThrow('not valid XML')
  })

  it('enforces the playlist text size limit', () => {
    expect(() => parsePlaylist('x'.repeat(2 * 1024 * 1024 + 1), base)).toThrow('too large')
  })

  it('caps the number of M3U entries at 500', () => {
    const content = Array.from({ length: 510 }, (_, index) => `https://media.example.com/${index}.mp3`).join('\n')
    expect(parseM3U(content, base)).toHaveLength(500)
  })
})

describe('local media library', () => {
  beforeEach(() => localStorage.clear())

  it('records history and preserves saved playback position', () => {
    recordHistory('https://media.example.com/movie.mp4', 'Movie', 'video')
    savePosition('https://media.example.com/movie.mp4', 37, 120)
    expect(readLibrary().history[0]).toMatchObject({ title: 'Movie', position: 37, duration: 120, restorable: true })
  })

  it('does not persist query parameters from signed URLs', () => {
    recordHistory('https://media.example.com/live.m3u8?token=secret#session', 'Live', 'hls')
    const item = readLibrary().history[0]
    expect(item.url).toBe('https://media.example.com/live.m3u8')
    expect(item.restorable).toBe(false)
    expect(JSON.stringify(item)).not.toContain('secret')
  })

  it('toggles favorites and removes history and favorite entries', () => {
    const url = 'https://media.example.com/song.mp3'
    toggleFavorite(url, 'Song', 'audio')
    expect(readLibrary().favorites).toHaveLength(1)
    toggleFavorite(url, 'Song', 'audio')
    expect(readLibrary().favorites).toHaveLength(0)
    recordHistory(url, 'Song', 'audio')
    const id = readLibrary().history[0].id
    removeHistory(id)
    expect(readLibrary().history).toHaveLength(0)
    toggleFavorite(url, 'Song', 'audio')
    removeFavorite(id)
    expect(readLibrary().favorites).toHaveLength(0)
  })
})
