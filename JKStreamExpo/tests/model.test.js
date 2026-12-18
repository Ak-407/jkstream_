const test=require('node:test'),assert=require('node:assert/strict');
const {filter,getRows}=require('../model');
const job={title:'Assistant',organization:'JKSSB',link:'https://www.freejobalert.com/jobs',qualification:'Diploma'};
const data={freejobalert:[job,{...job,last_date:'01-01-2000'}],jobupdates:[{group:'reminders',title:'Deadline'}],jkpsc:[{title:'Exam'}]};
test('active government search',()=>assert.equal(filter(getRows(data,'All jobs'),'diploma jkssb').length,1));
test('distinct categories',()=>{assert.equal(getRows(data,'jkpsc')[0].tag,'JKPSC');assert.equal(getRows(data,'reminders')[0].tag,'All India');assert.equal(getRows(data,'Local').length,0)});
test('only approved sources',()=>assert.equal(filter([{url:'https://jkpsc.nic.in.fake.net/'}],'').length,0));
