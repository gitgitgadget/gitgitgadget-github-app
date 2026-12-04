const mockRequest = jest.fn()
jest.mock('https', () => ({ request: mockRequest }))

const { EventEmitter } = require('events')
const { httpsRequestBuffer } = require('../GitGitGadget/https-request')

test('sends and receives Git protocol data as buffers with a timeout', async () => {
    const request = new EventEmitter()
    request.write = jest.fn()
    request.setTimeout = jest.fn()
    request.destroy = jest.fn()
    request.end = () => {
        const response = new EventEmitter()
        response.statusCode = 200
        mockRequest.mock.calls[0][1](response)
        response.emit('data', Buffer.from([0, 1, 2, 255]))
        response.emit('end')
    }
    mockRequest.mockReturnValue(request)

    const body = Buffer.from([0, 1, 2])
    const headers = {
        Accept: 'application/x-git-upload-pack-result',
        'Content-Type': 'application/x-git-upload-pack-request'
    }
    const response = await httpsRequestBuffer(null, 'example.com', 'POST', '/git-upload-pack', body, headers)

    expect(response).toEqual(Buffer.from([0, 1, 2, 255]))
    expect(mockRequest.mock.calls[0][0].headers).toMatchObject({
        ...headers,
        'Content-Length': body.length
    })
    expect(request.write).toHaveBeenCalledWith(body)
    expect(request.setTimeout).toHaveBeenCalledWith(30_000, expect.any(Function))
})
