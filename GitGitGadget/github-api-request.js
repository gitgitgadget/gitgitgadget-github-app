const gitHubAPIRequest = async (context, token, method, requestPath, payload) => {
    const { httpsRequest } = require('./https-request')
    const headers = {
        'X-GitHub-Api-Version': '2026-03-10',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
    }
    const answer = await httpsRequest(context, null, method, requestPath, payload, headers)
    if (answer.error) throw answer.error
    return answer
}

module.exports = {
    gitHubAPIRequest
}