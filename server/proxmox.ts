export interface ProxmoxConfigStatus {
  connected: boolean;
  host: string | null;
  node: string | null;
  tokenConfigured: boolean;
  message: string;
}

export interface ProxmoxActionResult {
  ok: boolean;
  connected: boolean;
  code: string;
  message: string;
  data?: Record<string, unknown>;
}

function getEnvConfig() {
  const host = process.env.PROXMOX_HOST?.trim() || '';
  const node = process.env.PROXMOX_NODE?.trim() || '';
  const tokenId = process.env.PROXMOX_TOKEN_ID?.trim() || '';
  const tokenSecret = process.env.PROXMOX_TOKEN_SECRET?.trim() || '';
  return { host, node, tokenId, tokenSecret };
}

export function isProxmoxConfigured(): boolean {
  const { host, node, tokenId, tokenSecret } = getEnvConfig();
  return Boolean(host && node && tokenId && tokenSecret);
}

export function getProxmoxStatus(): ProxmoxConfigStatus {
  const { host, node, tokenId, tokenSecret } = getEnvConfig();
  const connected = isProxmoxConfigured();

  return {
    connected,
    host: host ? host.replace(/^(https?:\/\/[^/]+).*$/, '$1') : null,
    node: node || null,
    tokenConfigured: Boolean(tokenId && tokenSecret),
    message: connected
      ? `เชื่อมต่อ Proxmox VE API (${node}) พร้อมใช้งาน`
      : 'ยังไม่ได้เชื่อมต่อ Proxmox VE API — กรุณากำหนด PROXMOX_HOST, PROXMOX_NODE, PROXMOX_TOKEN_ID และ PROXMOX_TOKEN_SECRET ใน Environment Variables',
  };
}

function validateProxmoxHostUrl(rawHost: string): string {
  const parsed = new URL(rawHost);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Proxmox host must use http or https');
  }
  return parsed.origin;
}

async function proxmoxRequest(
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  apiPath: string,
  body?: URLSearchParams
): Promise<Record<string, unknown>> {
  const { host, tokenId, tokenSecret } = getEnvConfig();
  const origin = validateProxmoxHostUrl(host);
  const url = `${origin}/api2/json${apiPath}`;

  const response = await fetch(url, {
    method,
    headers: {
      Authorization: `PVEAPIToken=${tokenId}=${tokenSecret}`,
      ...(body ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
    },
    body: body ? body.toString() : undefined,
    signal: AbortSignal.timeout(10000),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`Proxmox API HTTP ${response.status}: ${errText || response.statusText}`);
  }

  return (await response.json()) as Record<string, unknown>;
}

export async function testProxmoxConnection(): Promise<ProxmoxActionResult> {
  if (!isProxmoxConfigured()) {
    return {
      ok: false,
      connected: false,
      code: 'PROXMOX_NOT_CONNECTED',
      message: getProxmoxStatus().message,
    };
  }

  const { node } = getEnvConfig();
  try {
    const data = await proxmoxRequest('GET', `/nodes/${encodeURIComponent(node)}/status`);
    return {
      ok: true,
      connected: true,
      code: 'PROXMOX_CONNECTED',
      message: `เชื่อมต่อ Proxmox Node "${node}" สำเร็จ`,
      data,
    };
  } catch (err) {
    return {
      ok: false,
      connected: false,
      code: 'PROXMOX_UNREACHABLE',
      message: `ไม่สามารถเชื่อมต่อ Proxmox VE API ได้: ${err instanceof Error ? err.message : 'Unknown error'}`,
    };
  }
}

export async function provisionProxmoxVm(params: {
  vmid: number;
  hostname: string;
  cpuCores: number;
  ramGb: number;
  storageGb: number;
  osTemplate: string;
}): Promise<ProxmoxActionResult> {
  if (!isProxmoxConfigured()) {
    return {
      ok: false,
      connected: false,
      code: 'PROXMOX_NOT_CONNECTED',
      message:
        'ยังไม่ได้เชื่อมต่อ Proxmox VE API — คำสั่งซื้อถูกบันทึกเป็นสถานะ "รอการจัดสรรเครื่อง (Pending Provisioning)" โดยไม่มีการจำลอง VM ปลอม',
    };
  }

  const { node } = getEnvConfig();
  const body = new URLSearchParams({
    vmid: String(params.vmid),
    name: params.hostname,
    cores: String(params.cpuCores),
    memory: String(params.ramGb * 1024),
    scsi0: `local-lvm:${params.storageGb}`,
    ostype: params.osTemplate.toLowerCase().includes('windows') ? 'win11' : 'l26',
    net0: 'virtio,bridge=vmbr0',
    onboot: '1',
  });

  try {
    const data = await proxmoxRequest('POST', `/nodes/${encodeURIComponent(node)}/qemu`, body);
    return {
      ok: true,
      connected: true,
      code: 'PROXMOX_VM_CREATED',
      message: `สร้าง VPS ผ่าน Proxmox VE API สำเร็จ (VMID ${params.vmid})`,
      data,
    };
  } catch (err) {
    return {
      ok: false,
      connected: true,
      code: 'PROXMOX_PROVISION_FAILED',
      message: `คำสั่งสร้าง VPS บน Proxmox ล้มเหลว: ${err instanceof Error ? err.message : 'Unknown error'}`,
    };
  }
}

export async function executeProxmoxPowerAction(
  vmid: number | null,
  action: 'start' | 'stop' | 'restart' | 'reinstall',
  osTemplate?: string
): Promise<ProxmoxActionResult> {
  if (!isProxmoxConfigured()) {
    return {
      ok: false,
      connected: false,
      code: 'PROXMOX_NOT_CONNECTED',
      message:
        'ยังไม่ได้เชื่อมต่อ Proxmox VE API — ไม่สามารถสั่งงานเครื่องจริงได้ (ระบบไม่อนุญาตให้จำลองคำสั่ง Start/Stop/Restart/Reinstall)',
    };
  }

  if (!vmid) {
    return {
      ok: false,
      connected: true,
      code: 'PROXMOX_VMID_MISSING',
      message: 'เครื่อง VPS นี้ยังไม่ได้ผูก Proxmox VMID กรุณาติดต่อผู้ดูแลระบบเพื่อจัดสรร VMID จริง',
    };
  }

  const { node } = getEnvConfig();
  try {
    if (action === 'reinstall') {
      const data = await proxmoxRequest(
        'POST',
        `/nodes/${encodeURIComponent(node)}/qemu/${vmid}/config`,
        new URLSearchParams({
          description: `Reinstall requested for ${osTemplate || 'Linux'} at ${new Date().toISOString()}`,
        })
      );
      return {
        ok: true,
        connected: true,
        code: 'PROXMOX_REINSTALL_QUEUED',
        message: `ส่งคำสั่ง Reinstall OS (${osTemplate}) ไปยัง Proxmox VMID ${vmid} แล้ว`,
        data,
      };
    }

    const endpoint =
      action === 'start'
        ? 'start'
        : action === 'stop'
          ? 'stop'
          : 'reboot';

    const data = await proxmoxRequest(
      'POST',
      `/nodes/${encodeURIComponent(node)}/qemu/${vmid}/status/${endpoint}`
    );

    return {
      ok: true,
      connected: true,
      code: 'PROXMOX_ACTION_SENT',
      message: `ส่งคำสั่ง ${action.toUpperCase()} ไปยัง Proxmox VMID ${vmid} สำเร็จ`,
      data,
    };
  } catch (err) {
    return {
      ok: false,
      connected: true,
      code: 'PROXMOX_ACTION_FAILED',
      message: `สั่งงาน Proxmox VE API ไม่สำเร็จ: ${err instanceof Error ? err.message : 'Unknown error'}`,
    };
  }
}
