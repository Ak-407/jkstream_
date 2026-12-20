"""Use a synthetic PDF with no contact details to check Android document selection and upload."""
import json
import re
import subprocess
import time
import xml.etree.ElementTree as ET
from pathlib import Path

def fixture():
    stream = b'BT /F1 13 Tf 36 745 Td (Sample resume. Python and SQL developer with 3 years of experience.) Tj 0 -20 Td (Machine learning and data science. JavaScript, HTML and CSS.) Tj ET'
    objects = [b'<< /Type /Catalog /Pages 2 0 R >>', b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
               b'<< /Type /Page /Parent 2 0 R /Contents 4 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> >>',
               b'<< /Length %d >>\nstream\n'%len(stream)+stream+b'\nendstream', b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>']
    pdf=b'%PDF-1.4\n'
    offsets=[]
    for n,obj in enumerate(objects,1):
        offsets.append(len(pdf))
        pdf+=b'%d 0 obj\n'%n+obj+b'\nendobj\n'
    start=len(pdf)
    pdf+=b'xref\n0 6\n0000000000 65535 f \n'+b''.join(b'%010d 00000 n \n'%o for o in offsets)
    return pdf+b'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n'%start

def shell(*args):
    return subprocess.check_output(['adb','shell',*map(str,args)],timeout=25).decode()

def snapshot(name):
    with open('qa/'+name+'.png','wb') as png:
        subprocess.run(['adb','exec-out','screencap','-p'],stdout=png,check=True)

def labels():
    shell('uiautomator','dump','/sdcard/docs.xml')
    tree=ET.fromstring(shell('cat','/sdcard/docs.xml'))
    return [((i.get('text','')+' '+i.get('content-desc','')).strip(),i.get('bounds')) for i in tree.iter('node')]

def look(terms, tap=False, timeout=32):
    stop = time.time()+timeout
    rows=[]
    while time.time()<stop:
        time.sleep(.7)
        try: rows=labels()
        except (ET.ParseError, subprocess.SubprocessError): continue
        for term in terms.split('|'):
            for text,bounds in sorted(rows,key=lambda j:len(j[0])):
                if term.lower() in text.lower():
                    print('Visible:',text[:130])
                    if tap:
                        x,y,r,b=map(int,re.findall(r'\d+',bounds))
                        shell('input','tap',(x+r)//2,(y+b)//2)
                    return term
    print('Screen:', [x[:90] for x,_ in rows if x][:24])
    return None

def run():
    sample='Resume Sample.pdf'
    Path(sample).write_bytes(fixture())
    response = subprocess.check_output(['curl','-sS','--max-time','75','-F','resume=@'+sample+';type=application/pdf','-w','\n%{response_code}','https://jkstream.vercel.app/api/mobile/resume'])
    body,code=response.rsplit(b'\n',1)
    print('Server PDF response',code)
    if code==b'200': print('Score',json.loads(body).get('score'))
    subprocess.run(['adb','push',sample,'/sdcard/Download/'+sample],check=True)
    shell('am','broadcast','-a','android.intent.action.MEDIA_SCANNER_SCAN_FILE','-d','file:///sdcard/Download/Resume%20Sample.pdf')
    try:
        assert look('More',True,65)
        assert look('Resume analysis',True)
        assert look('Choose file',True)
        if not look('Resume Sample',True,9):
            assert look('Show roots|Show navigation drawer',True,9)
            assert look('Downloads',True)
            assert look('Resume Sample',True)
        assert look('Analyse',True)
        result=look('Keyword coverage|Could not|Try again|failed|check your connection|unsupported|Please choose|couldn’t|couldn’t read|timed out|unable to',timeout=80)
        print('Result:',result)
        assert result=='Keyword coverage'
    finally:
        snapshot('resume-upload')

if __name__ == '__main__': run()
