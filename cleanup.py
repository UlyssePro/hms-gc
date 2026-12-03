p = 'src/app/api/backup/route.ts'
s = open(p, encoding='utf-8').read()
old = """export async function GET() {
  return NextResponse.json({ ok: true, method: "GET" });
}

"""
s = s.replace(old, '')
open(p, 'w', encoding='utf-8').write(s)
print('done')
