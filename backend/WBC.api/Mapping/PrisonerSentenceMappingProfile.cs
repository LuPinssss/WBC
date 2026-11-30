using AutoMapper;
using WBC.api.Models.Entities;
using WBC.api.Models.DTOs;

namespace WBC.api.Mapping;

public class PrisonerSentenceMappingProfile : Profile
{
    public PrisonerSentenceMappingProfile()
    {
        // Entity to response DTO
        CreateMap<prisonersentence, PrisonerSentenceResponseDto>();

        // Create DTO to entity
        CreateMap<CreatePrisonerSentenceDto, prisonersentence>()
            .ForMember(dest => dest.SentenceID, opt => opt.Ignore())
            .ForMember(dest => dest.CreatedAt, opt => opt.Ignore())
            .ForMember(dest => dest.Prisoner, opt => opt.Ignore());

        // Update DTO to entity
        CreateMap<UpdatePrisonerSentenceDto, prisonersentence>()
            .ForMember(dest => dest.SentenceID, opt => opt.Ignore())
            .ForMember(dest => dest.PrisonerID, opt => opt.Ignore())
            .ForMember(dest => dest.CreatedAt, opt => opt.Ignore())
            .ForMember(dest => dest.Prisoner, opt => opt.Ignore());
    }
}
