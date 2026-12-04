const mockIsUpToDate = jest.fn()
const mockGetInstallationIdForRepo = jest.fn()
const mockGetInstallationAccessToken = jest.fn()
const mockListWorkflowRuns = jest.fn()
const mockTriggerWorkflowDispatch = jest.fn()

jest.mock('../GitGitGadget/mailing-list-mirror', () => ({ isUpToDate: mockIsUpToDate }))
jest.mock('../GitGitGadget/get-installation-id-for-repo', () => ({
    getInstallationIdForRepo: mockGetInstallationIdForRepo
}))
jest.mock('../GitGitGadget/get-installation-access-token', () => ({
    getInstallationAccessToken: mockGetInstallationAccessToken
}))
jest.mock('../GitGitGadget/trigger-workflow-dispatch', () => ({
    listWorkflowRuns: mockListWorkflowRuns,
    triggerWorkflowDispatch: mockTriggerWorkflowDispatch
}))

const syncMailingListMirror = require('../GitGitGadget/sync-mailing-list-mirror')
const context = () => ({ log: jest.fn() })

beforeEach(() => {
    jest.clearAllMocks()
    mockIsUpToDate.mockResolvedValue(true)
    mockGetInstallationIdForRepo.mockResolvedValue(17)
    mockGetInstallationAccessToken.mockResolvedValue('installation-token')
    mockListWorkflowRuns.mockResolvedValue([])
    mockTriggerWorkflowDispatch.mockResolvedValue({ html_url: 'https://github.com/run/1' })
})

test('does not request a workflow run when the mirror is current', async () => {
    await syncMailingListMirror(context())
    expect(mockListWorkflowRuns).not.toHaveBeenCalled()
})

test.each(['queued', 'in_progress', 'completed'])(
    'does not dispatch while a run is active or recently completed (%s)',
    async status => {
        const ctx = context()
        mockIsUpToDate.mockResolvedValue(false)
        mockListWorkflowRuns.mockResolvedValue([{
            status,
            updated_at: new Date().toISOString()
        }])

        await syncMailingListMirror(ctx)

        expect(mockListWorkflowRuns).toHaveBeenCalledTimes(1)
        expect(mockTriggerWorkflowDispatch).not.toHaveBeenCalled()
    }
)

test('dispatches once when lore is ahead and the last run is old', async () => {
    const ctx = context()
    mockIsUpToDate.mockResolvedValue(false)
    mockListWorkflowRuns.mockResolvedValue([
        { status: 'completed', updated_at: new Date(Date.now() - 10 * 60 * 1000).toISOString() }
    ])

    await syncMailingListMirror(ctx)

    expect(mockListWorkflowRuns).toHaveBeenCalledTimes(1)
    expect(mockTriggerWorkflowDispatch).toHaveBeenCalledTimes(1)
})
