"""Run with python -m pytest -q. Uses an isolated database and a local fake Feishu."""
import json
import os
from http.server import BaseHTTPRequestHandler,HTTPServer
import threading
import pytest
from fastapi.testclient import TestClient
import store as s
from main import app

@pytest.fixture
def demo(tmp_path,monkeypatch):
    received=[]
    class Receiver(BaseHTTPRequestHandler):
        def do_POST(self):
            received.append(json.loads(self.rfile.read(int(self.headers['Content-Length']))))
            self.send_response(200)
            self.end_headers()
            self.wfile.write(b'{"code":0}')
    server=HTTPServer(('127.0.0.1',0),Receiver)
    thread=threading.Thread(target=server.serve_forever,daemon=True)
    thread.start()
    monkeypatch.setattr(s,"DB",tmp_path/"test.db")
    monkeypatch.setenv('DEVICE_SEED','0')
    monkeypatch.setenv('FEISHU_WEBHOOK',f'http://127.0.0.1:{server.server_port}/receive')
    monkeypatch.setenv('FEISHU_SECRET','local-test')
    try:
        with TestClient(app) as client:
            def post(path,**kw):
                res=client.post('/api/'+path,json={'operator':'王工',**kw})
                assert res.status_code==200,res.text
                return res.json()
            post("types",name="泵")
            post("types",name="风机")
            for k in range(1,25):
                post("devices",type_id=1 if k<24 else 2,name=f'泵{k}',code=f'P-{k}',location='A')
            yield client,post,received
    finally:
        server.shutdown()
        thread.join()
        server.server_close()

def test_wear_episode_repair_and_export(demo):
    client,post,sent=demo
    def wear(v):
        post("wear",device_id=1,value=v)
    def alerts():
        return client.get('/api/state').json()['alerts']
    wear(69.99)
    assert not alerts() and not sent
    wear(70)
    assert len(sent)==1 and '耗损' in sent[0]['content']['text'] and 'sign' in sent[0]
    a=alerts()[0]
    assert a['operator']=='王工' and a['time'].endswith('+08:00') and a['delivery']=='已发送'
    wear(77)
    assert len(sent)==len(alerts())==1
    rid=post('repairs',alert_id=a['id'],note='更换零件')['id']
    assert alerts()[0]['status']=='处理中'
    post('review',id=rid,passed=False,note='返修')
    assert alerts()[0]['status']=='处理中'
    post('review',id=rid,passed=True,note='复核正常')
    wear(90)
    assert len(sent)==len(alerts())==1 and alerts()[0]['status']=='已处理'
    wear(65)
    wear(72)
    assert len(sent)==len(alerts())==2
    events=client.get('/api/history',params=dict(start=s.today(),end=s.today(),device_id=1,group_id=1,kind=s.WEAR,operator='王工')).json()
    assert events['total']>=5 and all(e['device_id']==1 and e['kind']==s.WEAR for e in events['items'])
    data=client.get('/api/export').json()
    assert set(data)==set('care cases types devices groups wear power weekly week_rules repairs history alerts inspections'.split())
    assert len(data['wear'])==6 and data['repairs'][0]['alert_id']==1
    assert '返修' in client.get('/api/export?fmt=csv').content.decode('utf-8-sig')
    assert client.post('/api/wear',json=dict(operator='李',role='操作员',device_id=1,value=60)).status_code==403
    assert client.post('/api/wear',json=dict(operator='王',device_id=1,value=101)).status_code==422

def test_power_boundary_and_scope(demo):
    client,post,sent=demo
    def state():
        return client.get('/api/state').json()
    def first():
        return next(r for r in state()['analysis'] if r['device_id']==1)
    post('power',day=s.today(),values={1:200,2:100,3:100,24:99})
    post('power',day='2020-01-01',values={4:100})
    assert first()['status']=='样本不足' and not sent
    post('power',day=s.today(),values={1:120,4:100})
    assert first()['baseline']==100 and first()['threshold']==120 and first()['status']=='正常' and not sent
    post('power',day=s.today(),values={1:120.0001})
    assert first()['status']=='异常' and len(sent)==1 and s.UNIT in sent[0]['content']['text']
    post('power',day=s.today(),values={1:150})
    assert len(sent)==1
    post('power',day=s.today(),values={1:118})
    assert state()['alerts'][0]['status']=='已处理'
    assert len(state()['readings'])==5
    assert len(client.get('/api/export?table=power').json()['power'])==10

def test_group_precision_and_inspection(demo):
    client,post,sent=demo
    def group():
        state=client.get('/api/state').json()
        return next(a for a in state['analysis'] if not a['device_id'] and a['group_id']==3)
    post('power',day=s.today(),values={k:10 for k in [*range(1,11),21,22,23,24]})
    assert group()['status']=='样本不足' and not sent
    post('power',day=s.today(),values={**{k:10 for k in range(11,21)},21:12,22:12,23:12})
    row=group()
    assert row['status']=='正常' and row['size']==3 and row['refs']==2 and row['baseline']==10 and not sent
    post('power',day=s.today(),values={21:12.0001})
    assert group()['status']=='异常' and len(sent)==2
    assert any(s.GROUP in m['content']['text'] for m in sent)
    post('inspections',group_id=3,result='异常',note='异响')
    post('inspections',group_id=3,device_id=21,result='异常',note='阀门')
    assert len(client.get('/api/export?table=inspections').json()['inspections'])==2
    assert client.get('/inspect/3').status_code==200
    assert client.get('/api/qr/3?base=http://localhost:8765').content.startswith(b'<svg')
    ids=[d['group_id'] for d in client.get('/api/state').json()['devices']]
    assert [ids.count(i) for i in range(1,5)]==[10,10,3,1]

def test_weekly_ranges_and_notifications(demo):
    client,post,sent=demo
    rules=dict(device_id=1,winter_from=11,summer_from=5,winter_min=100,winter_max=200,summer_min=220,summer_max=300)
    assert client.post('/api/week_rules',json={**rules,'operator':'甲','role':'操作员'}).status_code==403
    assert client.post('/api/week_rules',json={**rules,'operator':'甲','winter_from':5}).status_code==400
    post('week_rules',**rules)
    def submit(day,value):
        return post('weekly',device_id=1,day=day,value=value,role="操作员")
    assert submit('2025-05-01',100)['season']=='冬季'
    assert submit('2025-05-01',200)['status']=='正常'
    assert submit('2025-05-05',220)['season']=='夏季'
    assert submit('2025-05-12',300)['baseline']==220
    assert not sent
    assert submit('2025-05-19',300.01)['status']=='偏高'
    assert submit('2025-05-20',315)['day']=='2025-05-19'
    assert len(sent)==1 and '周能耗预警' in sent[0]['content']['text']
    assert submit('2025-05-26',245)['baseline']==260
    submit('2025-05-21',260)
    assert client.get('/api/state').json()['alerts'][0]['status']=='已处理'
    assert submit('2025-05-22',219.99)['status']=='偏低'
    assert len(sent)==1  # Low readings are marked, only high readings alert.
    assert len(client.get('/api/export?table=weekly').json()['weekly'])==9
    assert client.post('/api/weekly',json={'operator':'甲','device_id':2,'day':'2025-06-01','value':100}).status_code==400

def test_property_equipment_demo(tmp_path,monkeypatch):
    monkeypatch.setattr(s,"DB",tmp_path/"catalog.db")
    monkeypatch.setenv("DEVICE_SEED","1")
    monkeypatch.delenv("FEISHU_WEBHOOK",raising=False)
    with TestClient(app) as client:
        data=client.get("/api/state").json()
        assert [t["name"] for t in data["types"]]==["排污泵","变压器","消防泵","电梯","高压进线柜"]
        assert [g["type_id"] for g in data["groups"]]==[1,1,1,2,3,4,5]
        slots=[d["group_id"] for d in data["devices"]]
        assert [slots.count(i) for i in range(1,8)]==[10,10,4,10,10,2,2]
        assert [d["code"] for d in data["devices"] if d["code"].endswith("-001")]==[
            "PWB-001","BYQ-001","XFB-001","DT-001","GYG-001"]
        assert {w["device_id"] for w in data["weekly"]}==set(range(1,49))
        assert len([w for w in data["weekly"] if w["device_id"]==1 and w["operator"]=="演示数据"])==26
        assert all(len(data["daily"][str(did)])>=330 for did in range(1,49))
        refs={r["device_id"]:r["refs"] for r in data["analysis"] if r["device_id"]}
        assert [refs[i] for i in (1,25,35,45,47)]==[23,9,7,1,1]
        assert all(r["status"]=="样本不足" for r in data["analysis"] if r["group_id"] in (6,7))
        assert next(a["refs"] for a in data["alerts"] if a["device_id"]==30)==9

def test_week_review_and_batch(demo):
    client,post,sent=demo
    limits=dict(device_id=1,device_ids=[1,2],winter_from=11,summer_from=5,winter_min=100,winter_max=200,
                summer_min=220,summer_max=300,transition_months=[4,10],transition_min=120,transition_max=160)
    post("week_rules",**limits)
    def read(value,did=2):
        return post("weekly",device_id=did,day="2025-04-10",value=value)
    assert read(120)["season"]=="过渡季"
    assert read(160)["status"]=="正常" and read(119)["status"]=="偏低"
    assert not sent
    assert read(161)["status"]=="偏高" and len(sent)==1
    state=lambda:client.get("/api/state").json()
    a=state()["alerts"][0]
    assert a["review_status"]=="待复核" and a["upper"]==160 and a["lower"]==120
    assert client.post("/api/close",json=dict(operator="甲",id=a["id"],note="先关单")).status_code==400
    review=dict(id=a["id"],value=161,rule_id=a["rule_id"],decision="已忽略",note="核对计划试机")
    post("week_review",**review)
    assert state()["alerts"][0]["review_status"]=="已忽略"
    assert client.post("/api/week_review",json={**review,"operator":"甲"}).status_code==400
    read(145)
    read(180)
    a=state()["alerts"][0]
    post("week_review",id=a["id"],value=180,rule_id=a["rule_id"],decision="已确认",note="确认异常")
    rid=post("repairs",alert_id=a["id"],note="检查止回阀")["id"]
    post("review",id=rid,note="已试运行",passed=True)
    assert state()["alerts"][0]["status"]=="已处理"
    assert state()["alerts"][0]["review_status"]=="已确认"
    assert len([r for r in client.get('/api/export').json()['history'] if '预警复核' in r['action']])==2

def test_care_lifecycle(demo):
    client,post,_=demo
    def care(event,**payload):
        return post("care",event=event,device_id=2,detail=event,payload=payload)
    def export():
        return client.get("/api/export").json()
    def device():
        return export()["devices"][1]
    score=dict(values=[0]*28,dimensions=[60]*5,score=60,grade="预警",action="检修",template="通用",red="未触发",memo="")
    for state in ("备用","停机","故障停用","报废/封存","运行"):
        care("运行状态",state=state,approved=True,approval="试验-01",reason="人工核实")
        assert device()["operating_state"]==state
        if state!="运行":
            res=client.post("/api/care",json=dict(event="健康评估",operator="李",device_id=2,detail="测试",payload=score))
            assert res.status_code==400
    care("健康评估",**score)
    order=export()["repairs"][-1]
    assert order["status"]=="待检修" and device()["operating_state"]=="维修中"
    from datetime import date
    assert (date.fromisoformat(order['due'])-date.fromisoformat(s.today())).days==7
    post("review",id=order["id"],passed=True,note="已试运行")
    assert device()["operating_state"]=="运行"
    care("健康评估",**{**score,"score":49,"grade":"高危"})
    data=export()
    assert {r['payload']['recipient'] for r in data["care"] if r["event"]=="站内通知"}=={"责任人","主管"}
    task=next(r for r in data['care'] if r['event']=="大修报废评估")
    care("评估结论",task_id=task["id"],conclusion="待现场确认")
    care("问诊归档",report="排污泵异响")
    assert device()["health_grade"]=="高危"
    assert '排污泵异响' in client.get('/api/export?fmt=csv').content.decode('utf-8-sig')
    assert any(c["type"]=="地库公共照明" for c in data['cases'])
    assert client.get('/api/history?category=运行状态').json()['total']>=7
