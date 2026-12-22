"""Check public screens without entering credentials or posting real jobs."""
import re
import sys
import subprocess
import time
import xml.etree.ElementTree as ET

PACKAGE = 'in.jkstream.expoapp'

def shell(*args):
    return subprocess.check_output(['adb','shell',*map(str,args)], timeout=25).decode()

def snapshot(name):
    with open('qa/'+name+'.png','wb') as png:
        subprocess.run(['adb','exec-out','screencap','-p'],stdout=png,check=True)

def screen():
    shell('uiautomator','dump','/sdcard/check.xml')
    tree = ET.fromstring(shell('cat','/sdcard/check.xml'))
    return [(node.get('package'),(node.get('text','')+' '+node.get('content-desc','')).strip(),node.get('bounds')) for node in tree.iter('node')]

def find(label, tap=False, timeout=32, scroll=False):
    end=time.time()+timeout
    rows=[]
    attempts=0
    while time.time() < end:
        time.sleep(.7)
        try:
            rows=screen()
        except (ET.ParseError,subprocess.SubprocessError):
            continue
        attempts+=1
        for package, text, bounds in sorted(rows, key=lambda item: len(item[1])):
            if package == PACKAGE and (label == text or label in text):
                print('Verified in JK Stream',label)
                if tap:
                    x,y,r,b=map(int,re.findall(r'\d+',bounds))
                    shell('input','tap',(x+r)//2,(y+b)//2)
                return
        if scroll and attempts % 2 == 0:
            shell('input','swipe',560,1700,560,870,350)
    snapshot('issue')
    print([(p, t[:42]) for p,t,_ in rows if t][:30])
    raise AssertionError(label)

def back():
    shell('input','keyevent','4')
    time.sleep(1)

if '--preview-only' in sys.argv:
    find('Preview',True,65)
    find('Career preview',timeout=42)
    snapshot('preview')
    find('My picks',True)
    find('Smart job matching')
    find('Select all',True)
    find('19 of 19 selected')
    snapshot('preview-picks')
    find('Tracker',True)
    find('Application tracker')
    snapshot('preview-tracker')
    find('Jobs',True)
    find('Preview',True)
    find('Application tracker')
    find('My picks',True)
    find('19 of 19 selected')
    find('Clear picks',True)
    find('0 of 19 selected')
    find('Updates',True)
    find('News & resources')
    print('PASS: in-app preview, picks, tracker, tab switching and News first')
    sys.exit(0)

find('Account',True,60)
find('Email or username')
back()
find('Chat',True)
find('StreamChat')
snapshot('streamchat')
find('Latest JKSSB notices',True)
find('Clear chat',timeout=45)
time.sleep(1)
snapshot('answer')
find('Updates',True)
find('News & resources')
find('Details ›',timeout=50)
snapshot('news-first')
find('More',True)
find('Post a local job',True)
find('Email or username',timeout=40)
find('Sign in to post a local job')
assert not any('₹' in text or 'Featured' in text for package,text,_ in screen() if package==PACKAGE)
snapshot('login-first')
back()
find('Mock tests',True)
find('Web Development',True)
find('What does HTML')
snapshot('quiz')
back()
find('News & resources',True,scroll=True)
find('News & resources')
find('Details ›',timeout=50)
time.sleep(4)
snapshot('news')
find('Details ›',True)
find('Close page')
time.sleep(2)
snapshot('article')
find('Close page',True)
find('Jobs',True)
find('Open news',True)
find('News & resources')
shell('input','swipe',540,1850,540,720,600)
time.sleep(3)
snapshot('photos')
find('Chat',True)
find('Clear chat')
find('Clear chat',True)
find('Latest JKPSC notices',True)
find('Clear chat',timeout=45)
snapshot('psc')
print('PASS: News first, employer login first, StreamChat, both exam boards, practice and photo news in JK Stream')
