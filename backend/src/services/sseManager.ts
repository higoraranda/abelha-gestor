import { Response } from "express"

// Map de organizationId → conjunto de respostas SSE abertas
const clients = new Map<string, Map<Response, () => Promise<boolean>>>()

export function addClient(orgId: string, res: Response, authorize: () => Promise<boolean>): void {
  if (!clients.has(orgId)) clients.set(orgId, new Map())
  clients.get(orgId)!.set(res, authorize)
}

export function removeClient(orgId: string, res: Response): void {
  clients.get(orgId)?.delete(res)
  if (clients.get(orgId)?.size === 0) clients.delete(orgId)
}

export function emit(orgId: string, event: string, data: unknown): void {
  const orgClients = clients.get(orgId)
  if (!orgClients) return
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`
  for (const [res, authorize] of orgClients) {
    void authorize().then(allowed => {
      if (res.writableEnded) return
      if (allowed) res.write(payload)
      else res.end()
    }).catch(() => res.end())
  }
}
