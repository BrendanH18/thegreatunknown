import { serveJobs } from '../core/jobs.worker'
import { starsJob } from '../universe/stars.worker'

serveJobs(starsJob)
