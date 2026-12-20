"""Check public screens without entering credentials or posting real jobs."""
import re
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

find('Account',True,60)
find('Email or username')
snapshot('sign-in')
find('Sign in', True)
find('Please fill in all fields.')
find('Create an account',True,scroll=True)
find('Email address')
snapshot('registration')
back()
find('Local',True)
find('All local jobs',True)
find('Post a job',True)
find('Sign in to publish')
snapshot('post')
back()
find('Practice',True)
find('Web Development',True)
find('What does HTML')
snapshot('quiz')
find('More',True)
find('Resume analysis',True)
find('Choose file')
snapshot('resume')
back()
find('Upload an exam notice',True,scroll=True)
find('Extract notice text')
snapshot('ocr')
back()
find('News & resources',True,scroll=True)
find('JKSSB')
snapshot('news')
find('Details ›',True,scroll=True)
find('Close page')
time.sleep(3)
snapshot('article')
find('Close page',True)
find('Jobs',True)
find('Local',True)
find('All local jobs',True)
find('Details ›',True,scroll=True)
find('Share listing')
find('Job title')
snapshot('local-job')
print('PASS: in-app screens after upgrade')
