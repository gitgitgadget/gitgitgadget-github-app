const { isUpToDate } = require('./mailing-list-mirror')

const SYNC_WORKFLOW = 'sync-mailing-list-mirror.yml'
const WORKFLOWS_BRANCH = 'main'
const SYNC_INTERVAL_MS = 5 * 60 * 1000

const syncMailingListMirror = async context => {
    try {
        const { readFileSync } = require('fs')
        const config = JSON.parse(readFileSync(`${__dirname}/gitgitgadget-config.json`))
        if (await isUpToDate(config, context)) {
            context.log('Mailing-list mirror is up to date')
            return
        }

        const { owner, name } = config.workflowsRepo
        const { getInstallationIdForRepo } = require('./get-installation-id-for-repo')
        const { getInstallationAccessToken } = require('./get-installation-access-token')
        const installationID = await getInstallationIdForRepo(context, owner, name)
        const token = await getInstallationAccessToken(context, installationID)
        const { listWorkflowRuns, triggerWorkflowDispatch } = require('./trigger-workflow-dispatch')

        const runs = await listWorkflowRuns(context, token, owner, name, SYNC_WORKFLOW, WORKFLOWS_BRANCH)
        if (runs.some(run => run.status === 'queued' || run.status === 'in_progress')) {
            context.log('Skipping mirror sync; a run is already queued or in progress')
            return
        }
        const completedRecently = runs.some(run => {
            const completedAt = Date.parse(run.updated_at)
            return run.status === 'completed' && Number.isFinite(completedAt) && Date.now() - completedAt < SYNC_INTERVAL_MS
        })
        if (completedRecently) {
            context.log('Skipping mirror sync; a run completed within the last five minutes')
            return
        }

        const run = await triggerWorkflowDispatch(context, token, owner, name, SYNC_WORKFLOW, WORKFLOWS_BRANCH)
        context.log(`Triggered mailing-list mirror sync: ${run.html_url}`)
    } catch (e) {
        context.log('Caught exception ', e)
        throw e
    }
}

module.exports = syncMailingListMirror
