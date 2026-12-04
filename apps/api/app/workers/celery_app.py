import os
from celery import Celery

app = Celery("operix", broker=os.environ["REDIS_URL"])
app.conf.update(accept_content=["json"], task_serializer="json", task_ignore_result=True)
