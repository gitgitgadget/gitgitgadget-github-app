const gently = require('./gently')

const httpsRequest = async (context, hostname, method, requestPath, body, headers, responseType = 'json', timeout = 0) => {
    headers = {
        'User-Agent': 'GitForWindowsHelper/0.0',
        Accept: 'application/json',
        ...headers || {}
    }
    if (body !== undefined && body !== null) {
        if (typeof body === 'object' && !Buffer.isBuffer(body)) body = JSON.stringify(body)
        headers['Content-Type'] = headers['Content-Type'] || 'application/json'
        headers['Content-Length'] = typeof body === 'string' ? Buffer.byteLength(body) : body.length
    }
    const options = {
        port: 443,
        hostname: hostname || 'api.github.com',
        method: method || 'GET',
        path: requestPath,
        headers
    }
    return new Promise((resolve, reject) => {
        try {
            const https = require('https')
            const req = https.request(options, res => {
                res.on('error', e => reject(e))

                if (res.statusCode === 204) {
                    resolve({
                        statusCode: res.statusCode,
                        statusMessage: res.statusMessage,
                        headers: res.headers
                    })
                    return
                }

                const chunks = []
                res.on('data', data => chunks.push(data))
                res.on('end', () => {
                    const response = Buffer.concat(chunks)
                    if (res.statusCode > 299) {
                        const json = response.toString('utf-8')
                        reject({
                            statusCode: res.statusCode,
                            statusMessage: res.statusMessage,
                            requestMethod: options.method,
                            requestPath: options.path,
                            body: json,
                            json: gently(() => JSON.parse(json))
                        })
                        return
                    }
                    if (responseType === 'buffer') {
                        resolve(response)
                        return
                    }
                    const text = response.toString('utf-8')
                    if (responseType === 'text') {
                        resolve(text)
                        return
                    }
                    try {
                        resolve(JSON.parse(text))
                    } catch (e) {
                        reject(`Invalid JSON: ${text}`)
                    }
                })
            })
            req.on('error', err => reject(err))
            if (timeout) req.setTimeout(timeout, () => req.destroy(new Error(`Timed out requesting ${requestPath}`)))
            if (body) req.write(body)
            req.end()
        } catch (e) {
            reject(e)
        }
    })
}

const httpsRequestBuffer = (context, hostname, method, requestPath, body, headers, timeout = 30_000) =>
    httpsRequest(context, hostname, method, requestPath, body, headers, 'buffer', timeout)

const doesURLReturn404 = async url => {
    const match = url.match(/^https:\/\/([^/]+?)(:\d+)?(\/.*)?$/)
    if (!match) throw new Error(`Could not parse URL ${url}`)

    const https = require('https')
    const options = {
        method: 'HEAD',
        host: match[1],
        port: Number.parseInt(match[2] || '443'),
        path: match[3] || '/'
    }
    return new Promise((resolve, reject) => {
        https.request(options, res => {
            if (res.error) reject(res.error)
            else if (res.statusCode === 404) resolve(true)
            else if (res.statusCode === 200) resolve(false)
            else reject(`Unexpected statusCode: ${res.statusCode}`)
        }).end()
    })
}

module.exports = {
    httpsRequest,
    httpsRequestBuffer,
    doesURLReturn404
}
