package com.testnexus.repository;

import com.testnexus.entity.AdaptiveModelSnapshot;
import com.testnexus.entity.AdaptiveSession.ModelType;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;

public interface AdaptiveModelSnapshotRepository extends JpaRepository<AdaptiveModelSnapshot, Long> {
    Optional<AdaptiveModelSnapshot> findFirstByModelTypeAndActiveTrueOrderByVersionDesc(ModelType modelType);
    Optional<AdaptiveModelSnapshot> findFirstByModelTypeOrderByVersionDesc(ModelType modelType);
    List<AdaptiveModelSnapshot> findByModelTypeOrderByVersionDesc(ModelType modelType);
    List<AdaptiveModelSnapshot> findAllByOrderByTrainedAtDescIdDesc();
}
