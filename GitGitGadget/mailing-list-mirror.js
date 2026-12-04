const { httpsRequestBuffer } = require('./https-request')

const packetLine = value => {
    const data = Buffer.from(value)
    const length = data.length + 4
    if (length > 0xffff) throw new Error('Git protocol packet is too large')
    return Buffer.concat([Buffer.from(length.toString(16).padStart(4, '0')), data])
}

const parsePacketLines = body => {
    const packets = []
    let offset = 0
    while (offset < body.length) {
        if (offset + 4 > body.length) throw new Error('Truncated Git protocol packet header')
        const header = body.toString('ascii', offset, offset + 4)
        if (!/^[0-9a-f]{4}$/i.test(header)) throw new Error(`Invalid Git protocol packet header: ${header}`)

        const length = Number.parseInt(header, 16)
        offset += 4
        if (length === 0 || length === 1 || length === 2) {
            packets.push({ length })
            continue
        }
        // The pkt-line length includes its four-byte header.
        const payloadLength = length - 4
        if (payloadLength < 0 || offset + payloadLength > body.length) {
            throw new Error(`Invalid Git protocol packet length: ${length}`)
        }
        packets.push({ data: body.subarray(offset, offset + payloadLength) })
        offset += payloadLength
    }
    return packets
}

const parseCapabilities = (body, url) => {
    const packets = parsePacketLines(body)
    let index = 0

    // GitHub includes the HTTP service announcement; lore starts at version 2.
    if (packets[index]?.data?.toString('utf8').trimEnd() === '# service=git-upload-pack') {
        index++
        if (packets[index]?.length !== 0) throw new Error(`Invalid service announcement from ${url}`)
        index++
    }
    if (packets[index]?.data?.toString('utf8').trimEnd() !== 'version 2') {
        throw new Error(`Git server at ${url} did not advertise protocol v2`)
    }

    const capabilities = new Set()
    for (index++; index < packets.length && packets[index].length !== 0; index++) {
        const capability = packets[index].data?.toString('utf8').trimEnd()
        if (capability) capabilities.add(capability.split('=', 1)[0])
    }
    if (!capabilities.has('ls-refs')) throw new Error(`Git server at ${url} does not support ls-refs`)
}

const parseRefAdvertisement = (body, ref, url) => {
    for (const packet of parsePacketLines(body)) {
        const line = packet.data?.toString('utf8').trimEnd()
        if (!line) continue
        const match = line.match(/^([0-9a-f]{40,64}) (\S+)$/i)
        if (match && match[2] === ref) return match[1]
    }
    throw new Error(`Could not find ${ref} in ${url}`)
}

const getRef = async (context, url, ref) => {
    const { hostname, pathname } = new URL(url)
    const basePath = pathname.replace(/\/+$/, '')
    const protocolHeaders = {
        'Git-Protocol': 'version=2',
        'User-Agent': 'GitGitGadget/1.0'
    }
    const advertisement = await httpsRequestBuffer(
        context,
        hostname,
        'GET',
        `${basePath}/info/refs?service=git-upload-pack`,
        undefined,
        { ...protocolHeaders, Accept: 'application/x-git-upload-pack-advertisement' }
    )
    parseCapabilities(advertisement, url)

    const request = Buffer.concat([
        packetLine('command=ls-refs\n'),
        Buffer.from('0001'),
        packetLine(`ref-prefix ${ref}\n`),
        Buffer.from('0000')
    ])
    const response = await httpsRequestBuffer(
        context,
        hostname,
        'POST',
        `${basePath}/git-upload-pack`,
        request,
        {
            ...protocolHeaders,
            Accept: 'application/x-git-upload-pack-result',
            'Content-Type': 'application/x-git-upload-pack-request'
        }
    )
    return parseRefAdvertisement(response, ref, url)
}

const isUpToDate = async (config, context) => {
    if (!config.mailrepo.mirrorURL) return true

    const epoch = config.mailrepo.public_inbox_epoch || 1
    const sourceURL = new URL(config.mailrepo.url)
    sourceURL.pathname = `${sourceURL.pathname.replace(/\/+$/, '')}/${epoch}`
    sourceURL.search = ''
    sourceURL.hash = ''
    const mirrorURL = new URL(config.mailrepo.mirrorURL)
    if (sourceURL.protocol !== 'https:' || mirrorURL.protocol !== 'https:') {
        throw new Error('Mailing-list source and mirror URLs must use HTTPS')
    }
    mirrorURL.pathname = mirrorURL.pathname.replace(/\/+$/, '')
    if (!mirrorURL.pathname.endsWith('.git')) mirrorURL.pathname += '.git'

    const [sourceOID, mirrorOID] = await Promise.all([
        getRef(context, sourceURL.href, `refs/heads/${config.mailrepo.branch}`),
        getRef(context, mirrorURL.href, config.mailrepo.mirrorRef || `refs/heads/lore-${epoch}`)
    ])
    return sourceOID === mirrorOID
}

module.exports = { isUpToDate, parseCapabilities, parsePacketLines, parseRefAdvertisement }
