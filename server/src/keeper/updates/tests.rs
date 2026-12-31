use tokio::time::sleep;

use super::*;
use crate::shared::trial::{Asked, core, folder, tick};
use crate::shared::work::run;

#[test]
fn too_little_room_refuses_an_update_and_stops_only_the_one_that_runs() {
    run(async {
        let (_home, home) = folder();
        let free = Rc::new(Cell::new(ROOM - 1));
        let looks = Rc::new(Cell::new(0));
        let stops = Rc::new(Cell::new(0));
        let job = Rc::new(RefCell::new(None::<(Option<String>, oneshot::Sender<Value>)>));
        let (jobs, counted) = (job.clone(), stops.clone());
        let call = core(move |asked: Asked| {
            let (jobs, counted) = (jobs.clone(), counted.clone());
            async move {
                if asked.op == "stop" {
                    assert_eq!(asked.input["target_id"].as_str(), jobs.borrow().as_ref().unwrap().0.as_deref());
                    counted.set(counted.get() + 1);
                    return Ok(json!({}));
                }
                if asked.input["dry_run"] == true {
                    return Ok(json!({ "dry_run": true }));
                }
                asked.say(json!({ "dry_run": false }));
                let (sender, end) = oneshot::channel();
                jobs.replace(Some((asked.id, sender)));
                Ok(end.await.unwrap())
            }
        });
        let (room, looked) = (free.clone(), looks.clone());
        let space: Free = Box::new(move || {
            looked.set(looked.get() + 1);
            Ok(room.get())
        });
        let update = Updates::new(&home, call, space, String::new, || {}).unwrap();
        let end = async |state: &str| {
            job.take().unwrap().1.send(json!({ "state": state })).unwrap();
            tick().await;
        };
        // The clock now goes on by itself whenever everything waits.
        tokio::time::pause();
        assert_eq!(update.start(true).await.unwrap(), json!({ "dry_run": true }));
        assert_eq!(looks.get(), 0);
        let refused = update.start(false).await.unwrap_err();
        assert!(refused.is("core_failed") && refused.message.contains("15GiB"));
        assert!(job.borrow().is_none());
        free.set(ROOM);
        update.start(false).await.unwrap();
        free.set(ROOM - 1);
        sleep(SECOND * 3).await;
        assert_eq!(stops.get(), 1);
        end("stopped").await;
        assert_eq!(update.current()["state"], "failed");
        assert!(update.current()["error"]["message"].as_str().unwrap().contains("15GiB"));
        free.set(ROOM);
        update.start(false).await.unwrap();
        free.set(ROOM - 1);
        sleep(SECOND).await;
        end("done").await;
        assert_eq!(update.current(), json!({ "state": "done" }));
        let before = looks.get();
        sleep(SECOND * 2).await;
        assert_eq!(looks.get(), before);
    });
}
