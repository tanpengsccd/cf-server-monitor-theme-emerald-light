import { buildInstallInstanceFlag, buildUninstallScopeFlag } from './instanceCommand.js'

export const buildGhRawUrl = (proxy, path) => {
  const base = 'https://raw.githubusercontent.com'
  if (!proxy) return `${base}${path}`
  const cleanProxy = proxy.replace(/\/$/, '')
  return `${cleanProxy}/${base}${path}`
}

export const quotePosixShellArg = (value) => `'${String(value).replaceAll("'", `'\"'\"'`)}'`
export const quotePowerShellArg = (value) => `'${String(value).replaceAll("'", "''")}'`
export const quotePosixDoubleShellArg = (value) => `"${String(value)
  .replaceAll('\\', '\\\\')
  .replaceAll('"', '\\"')
  .replaceAll('$', '\\$')
  .replaceAll('`', '\\`')}"`

export function buildUninstallAsCfsmCommand(command) {
  const runuserCommand = `runuser -u cfsm -- env HOME="\${CFSM_HOME}" XDG_RUNTIME_DIR="/run/user/\${CFSM_UID}" DBUS_SESSION_BUS_ADDRESS="unix:path=/run/user/\${CFSM_UID}/bus" sh -c ${quotePosixDoubleShellArg(command)}`
  return [
    '(',
    'set -e',
    'if ! command -v runuser >/dev/null 2>&1; then echo "runuser required" >&2; exit 1; fi',
    'id cfsm >/dev/null 2>&1 || { echo "cfsm user not found" >&2; exit 1; }',
    'CFSM_UID=$(id -u cfsm)',
    'CFSM_HOME=$(getent passwd cfsm | cut -d: -f6); [ -n "${CFSM_HOME}" ] || CFSM_HOME=/home/cfsm',
    'if [ "$(id -u)" -eq 0 ]; then',
    `  ${runuserCommand}`,
    'elif command -v sudo >/dev/null 2>&1; then',
    `  sudo ${runuserCommand}`,
    'else',
    '  echo "root or sudo required" >&2; exit 1',
    'fi',
    ')'
  ].join('\n')
}

export function buildInstallAsCfsmCommand(command) {
  return [
    '(',
    'set -e',
    'if [ ! -d /run/systemd/system ] || ! command -v systemctl >/dev/null 2>&1 || ! command -v loginctl >/dev/null 2>&1 || ! command -v useradd >/dev/null 2>&1 || ! command -v runuser >/dev/null 2>&1; then echo "systemd + loginctl + useradd + runuser required" >&2; exit 1; fi',
    'if [ "$(id -u)" -eq 0 ]; then',
    '  as_root() { "$@"; }',
    'elif command -v sudo >/dev/null 2>&1; then',
    '  as_root() { sudo "$@"; }',
    'else',
    '  echo "root or sudo required" >&2; exit 1',
    'fi',
    'id cfsm >/dev/null 2>&1 || as_root useradd -m -s /bin/sh cfsm',
    'as_root loginctl enable-linger cfsm',
    'CFSM_UID=$(id -u cfsm)',
    'as_root systemctl start user@${CFSM_UID}.service',
    'if command -v getent >/dev/null 2>&1; then CFSM_HOME=$(getent passwd cfsm | cut -d: -f6); else CFSM_HOME=/home/cfsm; fi; [ -n "${CFSM_HOME}" ] || CFSM_HOME=/home/cfsm',
    `as_root runuser -u cfsm -- env HOME="\${CFSM_HOME}" XDG_RUNTIME_DIR="/run/user/\${CFSM_UID}" DBUS_SESSION_BUS_ADDRESS="unix:path=/run/user/\${CFSM_UID}/bus" sh -c ${quotePosixDoubleShellArg(command)}`,
    ')'
  ].join('\n')
}

export function buildUninstallCommand({
  host = '',
  targetOs = 'linux',
  version = 'go',
  ghProxy = '',
  installMode = 'current-user',
  instance = '',
  all = false
} = {}) {
  const isGo = version === 'go'
  const proxy = isGo ? String(ghProxy || '').trim() : ''
  if (isGo) {
    const scopeFlag = buildUninstallScopeFlag({ instance, all })
    const scopeParam = scopeFlag ? ` ${scopeFlag}` : ''
    if (targetOs === 'windows') {
      const ghUrl = buildGhRawUrl(proxy, '/huilang-me/cfsm-agent/main/install.ps1')
      const proxyParam = proxy ? ` --install-ghproxy=${quotePowerShellArg(proxy)}` : ''
      return `$script = "$env:TEMP\\install-cf-probe.ps1"; Invoke-WebRequest -Uri ${quotePowerShellArg(ghUrl)} -OutFile $script -UseBasicParsing; PowerShell -ExecutionPolicy Bypass -File $script uninstall${scopeParam}${proxyParam}`
    }
    const sudoPrefix = targetOs === 'mac' ? 'sudo ' : ''
    const ghUrl = buildGhRawUrl(proxy, '/huilang-me/cfsm-agent/main/install.sh')
    const proxyParam = proxy ? ` --install-ghproxy=${quotePosixShellArg(proxy)}` : ''
    const uninstallCommand = `curl -fsSL ${quotePosixShellArg(ghUrl)} | ${sudoPrefix}sh -s -- uninstall${scopeParam}${proxyParam}`
    if (targetOs === 'linux' && installMode === 'cfsm-user') {
      return buildUninstallAsCfsmCommand(uninstallCommand)
    }
    return uninstallCommand
  }
  if (targetOs === 'windows') {
    return `$script = Join-Path (Get-Location) 'uninstall-cf-probe.ps1'; Invoke-WebRequest -Uri '${host}/uninstall.ps1' -OutFile $script -UseBasicParsing; PowerShell -ExecutionPolicy Bypass -File $script`
  }
  return `curl -fsSL '${host}/uninstall.sh' | sh -s`
}

function resolveInstallUrls(host, targetOs, proxy, settings) {
  const base = String(host || '').trim().replace(/\/+$/, '')
  const extension = targetOs === 'windows' ? 'ps1' : 'sh'
  const scriptUrl = base
    ? `${base}/install-agent.${extension}`
    : buildGhRawUrl(proxy, `/huilang-me/cfsm-agent/main/install.${extension}`)
  const cfg = settings && typeof settings === 'object' ? settings : {}
  const privateEndpoint = Boolean(cfg.agent_report_host || cfg.agent_report_path)
  const updateUrl = (cfg.agent_report_host ? `https://${cfg.agent_report_host}` : base) + (cfg.agent_report_path || '/update')
  const quoted = targetOs === 'windows' ? quotePowerShellArg(updateUrl)
    : /^[A-Za-z0-9.:_/-]+$/.test(updateUrl) ? updateUrl : quotePosixShellArg(updateUrl)
  const reportFlag = (privateEndpoint ? '--report-url=' : '-url=') + quoted
  return { scriptUrl, updateUrl, reportFlag }
}

export function buildCustomInstallCommand({
  host = '',
  targetOs = 'linux',
  installMode = 'current-user',
  ghProxy = '',
  version = '',
  instance = '',
  settings = {},
  autoUpdate = false,
  serverId = '',
  secret = '',
  ua = ''
} = {}) {
  const autoUpdateFlag = autoUpdate ? 1 : 0
  const proxy = String(ghProxy || '').trim()
  const safeVersion = String(version || '').trim()
  const { scriptUrl, updateUrl, reportFlag } = resolveInstallUrls(host, targetOs, proxy, settings)
  const instanceFlag = buildInstallInstanceFlag(instance)
  const isDedicatedUserInstall = targetOs === 'linux' && installMode === 'cfsm-user'
  if (targetOs === 'windows') {
    const params = ['install']
    if (proxy) params.push(`--install-ghproxy=${quotePowerShellArg(proxy)}`)
    if (safeVersion) params.push(`--install-version=${quotePowerShellArg(safeVersion)}`)
    if (instanceFlag) params.push(instanceFlag)
    params.push(`-id='${serverId}'`, `-secret=${quotePowerShellArg(secret)}`, reportFlag, `-auto_update='${autoUpdateFlag}'`)
    if (ua) params.push(`-ua=${quotePowerShellArg(ua)}`)
    return `$script = "$env:TEMP\\install-cf-probe.ps1"; Invoke-WebRequest -Uri ${quotePowerShellArg(scriptUrl)} -OutFile $script -UseBasicParsing; PowerShell -ExecutionPolicy Bypass -File $script ${params.join(' ')}`
  }
  if (targetOs === 'docker') {
    const safeTag = /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$/.test(safeVersion) ? safeVersion : 'latest'
    const image = `ghcr.io/huilang-me/cfsm-agent:${safeTag}`
    const uaEnv = ua ? ` -e UA=${quotePosixShellArg(ua)}` : ''
    return [
      'docker run -d --name cf-probe --restart=unless-stopped --network=host --pid=host --cap-drop=ALL --cap-add=NET_RAW \\',
      '  -v cf-probe-data:/data \\',
      '  -v /etc/os-release:/etc/os-release:ro \\',
      `  -e SERVER_ID=${quotePosixShellArg(serverId)} -e SECRET=${quotePosixShellArg(secret)} -e WORKER_URL=${quotePosixShellArg(updateUrl)}${uaEnv} \\`,
      `  ${image}`
    ].join('\n')
  }
  const params = ['install']
  if (proxy) params.push(`--install-ghproxy=${quotePosixShellArg(proxy)}`)
  if (safeVersion) params.push(`--install-version=${quotePosixShellArg(safeVersion)}`)
  if (instanceFlag) params.push(instanceFlag)
  params.push(`-id=${serverId}`, `-secret=${quotePosixShellArg(secret)}`, reportFlag, `-auto_update=${autoUpdateFlag}`)
  if (ua) params.push(`-ua=${quotePosixShellArg(ua)}`)
  const installCommand = `curl -fsSL ${quotePosixShellArg(scriptUrl)} | sh -s -- ${params.join(' ')}`
  return isDedicatedUserInstall ? buildInstallAsCfsmCommand(installCommand) : installCommand
}

export function buildAutoDiscoveryInstallCommand({
  host = '',
  targetOs = 'linux',
  installMode = 'current-user',
  ghProxy = '',
  name = '',
  instance = '',
  version = '',
  settings = {},
  autoUpdate = false,
  secret = '',
  ua = ''
} = {}) {
  const proxy = String(ghProxy || '').trim()
  const agentVersion = String(version || '').trim()
  const { scriptUrl, reportFlag } = resolveInstallUrls(host, targetOs, proxy, settings)
  const instanceFlag = buildInstallInstanceFlag(instance)
  const autoUpdateFlag = autoUpdate ? 1 : 0
  const serverName = String(name || '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 100)

  if (targetOs === 'windows') {
    const params = ['install']
    if (proxy) params.push(`--install-ghproxy=${quotePowerShellArg(proxy)}`)
    if (agentVersion) params.push(`--install-version=${quotePowerShellArg(agentVersion)}`)
    if (instanceFlag) params.push(instanceFlag)
    params.push(`-secret=${quotePowerShellArg(secret)}`, reportFlag, `-auto_update='${autoUpdateFlag}'`)
    if (serverName) params.push(`-name=${quotePowerShellArg(serverName)}`)
    if (ua) params.push(`-ua=${quotePowerShellArg(ua)}`)
    return `$script = "$env:TEMP\\install-cf-probe.ps1"; Invoke-WebRequest -Uri ${quotePowerShellArg(scriptUrl)} -OutFile $script -UseBasicParsing; PowerShell -ExecutionPolicy Bypass -File $script ${params.join(' ')}`
  }
  const params = ['install']
  if (proxy) params.push(`--install-ghproxy=${quotePosixShellArg(proxy)}`)
  if (agentVersion) params.push(`--install-version=${quotePosixShellArg(agentVersion)}`)
  if (instanceFlag) params.push(instanceFlag)
  params.push(`-secret=${quotePosixShellArg(secret)}`, reportFlag, `-auto_update=${autoUpdateFlag}`)
  if (serverName) params.push(`-name=${quotePosixShellArg(serverName)}`)
  if (ua) params.push(`-ua=${quotePosixShellArg(ua)}`)
  const installCommand = `curl -fsSL ${quotePosixShellArg(scriptUrl)} | sh -s -- ${params.join(' ')}`
  return (targetOs === 'linux' && installMode === 'cfsm-user') ? buildInstallAsCfsmCommand(installCommand) : installCommand
}
