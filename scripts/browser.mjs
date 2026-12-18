import {chromium} from 'playwright-core'

// Keep the same GPU backend for the offline checks and visual inspection.
// CHROME_PATH also works with a separate Chromium installation.
export function launchChrome(...args){
  const executablePath=process.env.CHROME_PATH
  return chromium.launch({
    ...(executablePath ? {executablePath} : {channel:'chrome'}),
    headless:true,
    args:['--enable-gpu',...args]
  })
}
