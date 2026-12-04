const mockHttpsRequestBuffer = jest.fn()
jest.mock('../GitGitGadget/https-request', () => ({ httpsRequestBuffer: mockHttpsRequestBuffer }))

const { isUpToDate, parseRefAdvertisement } = require('../GitGitGadget/mailing-list-mirror')

const packet = line => {
    const data = Buffer.from(line)
    return Buffer.concat([Buffer.from((data.length + 4).toString(16).padStart(4, '0')), data])
}
const capabilities = serviceAnnouncement => Buffer.concat([
    ...(serviceAnnouncement ? [packet('# service=git-upload-pack\n'), Buffer.from('0000')] : []),
    packet('version 2\n'),
    packet('ls-refs=unborn\n'),
    Buffer.from('0000')
])

const config = () => ({
    mailrepo: {
        url: 'https://lore.kernel.org/git',
        branch: 'master',
        public_inbox_epoch: 1,
        mirrorURL: 'https://github.com/gitgitgadget/git-mailing-list-mirror/',
        mirrorRef: 'refs/heads/lore-1'
    }
})

beforeEach(() => jest.clearAllMocks())

test('requests only the configured refs from both protocol-v2 servers', async () => {
    const oid = 'a'.repeat(40)
    mockHttpsRequestBuffer.mockImplementation(async (_context, hostname, method) => {
        if (method === 'GET') return capabilities(hostname === 'github.com')
        return packet(`${oid} ${hostname === 'github.com' ? 'refs/heads/lore-1' : 'refs/heads/master'}\n`)
    })

    await expect(isUpToDate(config())).resolves.toBe(true)

    const requests = mockHttpsRequestBuffer.mock.calls
    expect(requests.filter(([, , method]) => method === 'POST')).toHaveLength(2)
    expect(requests.filter(([, , method]) => method === 'POST').every(([, , , , body]) =>
        body.toString().includes('ref-prefix refs/heads/'))).toBe(true)
    expect(requests.some(([, hostname, , path]) => hostname === 'github.com' && path.includes('.git/git-upload-pack'))).toBe(true)
})

test('matches the complete ref name, not a longer ref with the same prefix', () => {
    const wanted = 'a'.repeat(40)
    const other = 'b'.repeat(40)
    const body = Buffer.concat([
        packet(`${other} refs/heads/lore-10\n`),
        packet(`${wanted} refs/heads/lore-1\n`),
        Buffer.from('0000')
    ])

    expect(parseRefAdvertisement(body, 'refs/heads/lore-1', 'https://example.com/repo.git')).toBe(wanted)
})
